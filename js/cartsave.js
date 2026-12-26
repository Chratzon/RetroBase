// Spielstand zwischen Handy und Modul abgleichen.
//
// Ein Modul hat genau einen Spielstand-Speicher, und den belegt das Spiel selbst. Einen zweiten
// Platz gibt es dort nicht: Zurückschreiben ersetzt den Stand auf dem Modul. Deshalb gilt:
//   - Bevor RetroBase einen Stand überschreibt, der nicht von RetroBase stammt, wird er gesichert.
//   - Geschrieben wird nur, wenn auf dem Modul noch das liegt, was RetroBase dort zuletzt gesehen hat.
//   - Vor dem Schreiben wird vermerkt, was geschrieben wird. Wird das Modul mittendrin gezogen,
//     erkennt RetroBase den halben Stand beim nächsten Einstecken und schreibt ihn fertig.
//   - Nach dem Schreiben wird zurückgelesen und verglichen.
//
// reader ist ein CartReader (readRam, writeRam), store ist db.js. Beides kommt von außen, damit
// sich der Abgleich ohne Gerät testen lässt (js/test/cartsave.test.mjs).

const BLOCK = 256; // so viel schreibt die Firmware am Stück
const MAPPERS = ['ROM', 'MBC1', 'MBC2', 'MBC3', 'MBC5']; // andere unterstützt die Firmware nur versuchsweise

export const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

export const cartKey = (info) => (info?.logo ? `${info.title}|${info.globalChecksum}` : null);

export const canAutoSave = (info) => info.ram > 0 && info.battery && MAPPERS.includes(info.mapper);

// Der Teil des Spielstands, der aufs Modul passt. Dahinter kann der Emulator die Uhrzeit ablegen.
// MBC2 speichert nur 4 Bit pro Byte, die oberen liest die Firmware immer als 1.
export function cartPart(save, info) {
  if (!save || save.length < info.ram) return null;
  const part = save.slice(0, info.ram);
  return info.mapper === 'MBC2' ? part.map((v) => v | 0xf0) : part;
}

export class CartSaveError extends Error {}

// Zweimal gleich gelesen, sonst war ein Kontakt kurz weg
async function readStable(reader) {
  let last = (await reader.readRam()).bytes;
  for (let i = 0; i < 3; i++) {
    const next = (await reader.readRam()).bytes;
    if (sameBytes(last, next)) return next;
    last = next;
  }
  throw new CartSaveError('Der Spielstand auf dem Modul lässt sich nicht sicher lesen. Kontakte reinigen und neu einstecken.');
}

// Halb geschriebener Stand: jeder Block ist entweder alt oder neu, höchstens einer ist gemischt.
function isTorn(bytes, { from, to }) {
  if (bytes.length !== from.length || bytes.length !== to.length) return false;
  let mixed = 0;
  for (let i = 0; i < bytes.length; i += BLOCK) {
    const b = bytes.subarray(i, i + BLOCK);
    if (!sameBytes(b, from.subarray(i, i + BLOCK)) && !sameBytes(b, to.subarray(i, i + BLOCK))) mixed++;
  }
  return mixed <= 1;
}

// Liegt auf dem Modul das, was RetroBase dort zuletzt gesehen oder geschrieben hat?
// Alles, was nicht genau so bekannt ist, wird gesichert, auch ein vermutlich halber Stand.
async function checkKnown(store, romId, cart) {
  const sync = await store.getCartSync(romId);
  if (sync && (sameBytes(cart, sync.base) || (sync.pending && sameBytes(cart, sync.pending.to)))) return true;
  await store.addSaveBackup(romId, cart, 'cart');
  return !!sync?.pending && isTorn(cart, sync.pending);
}

// Vergleicht Modul und Handy. Sichert den Modulstand, wenn er nicht von RetroBase stammt.
//   same      beide gleich
//   phone     auf dem Handy wurde weitergespielt, das Modul ist unverändert
//   cart      auf dem Handy gibt es noch keinen (passenden) Stand
//   conflict  verschiedene Stände, nur der Nutzer weiß, welcher gilt
export async function compare(reader, store, romId, info) {
  const cart = await readStable(reader);
  const save = await store.getSave(romId);
  const phone = cartPart(save, info);
  const known = await checkKnown(store, romId, cart);
  if (phone && sameBytes(cart, phone)) {
    await store.putCartSync(romId, { base: cart, pending: null });
    return { kind: 'same', cart, phone };
  }
  if (!phone) return { kind: 'cart', cart, phone: null };
  return { kind: known ? 'phone' : 'conflict', cart, phone };
}

// Der Stand vom Modul gilt ab jetzt auch auf dem Handy. Der bisherige vom Handy wird gesichert.
export async function useCart(store, romId, info, cart) {
  const save = await store.getSave(romId);
  if (save) await store.addSaveBackup(romId, save, 'phone');
  const clock = save && save.length > info.ram ? save.subarray(info.ram) : new Uint8Array(0);
  const next = new Uint8Array(cart.length + clock.length);
  next.set(cart);
  next.set(clock, cart.length);
  await store.putSave(romId, next);
  await store.putCartSync(romId, { base: cart, pending: null });
}

// Nach einer bewussten Entscheidung für den Stand vom Handy: Der (gesicherte) Modulstand darf ersetzt werden.
export const allowOverwrite = (store, romId, cart) => store.putCartSync(romId, { base: cart, pending: null });

// Schreibt data aufs Modul und prüft das Ergebnis. backup: den Stand davor zusätzlich sichern.
export async function writeCart(reader, store, romId, info, data, { onProgress, backup = false } = {}) {
  const now = await reader.info();
  if (cartKey(now) !== cartKey(info) || now.ram !== info.ram) throw new CartSaveError('Das Modul steckt nicht mehr.');
  const cart = await readStable(reader);
  if (!(await checkKnown(store, romId, cart))) {
    const err = new CartSaveError('Auf dem Modul liegt ein anderer Spielstand. Er wurde nicht überschrieben.');
    err.foreign = true;
    throw err;
  }
  if (!sameBytes(cart, data)) {
    if (backup) await store.addSaveBackup(romId, cart, 'cart');
    // from ist immer das, was wirklich auf dem Modul liegt, auch ein halber Stand: So wird auch ein zweiter Abbruch erkannt
    await store.putCartSync(romId, { base: cart, pending: { from: cart, to: data } });
    let ok = false;
    for (let i = 0; i < 2 && !ok; i++) {
      await reader.writeRam(data, onProgress);
      ok = sameBytes((await reader.readRam()).bytes, data);
    }
    if (!ok) throw new CartSaveError('Der Spielstand auf dem Modul weicht nach dem Schreiben ab. Auf dem Handy ist er sicher.');
  }
  await store.putCartSync(romId, { base: data, pending: null });
}
