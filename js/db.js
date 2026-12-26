// Lokale Persistenz über IndexedDB.
// Stores:
//   roms   – Schlüssel: id (SHA-256 der ROM-Bytes). Felder: id, console, title, fileName, size, bytes, addedAt, lastPlayed
//   states – Schlüssel: "<romId>:<slot>". Felder: key, romId, slot, savedAt, state, shot (PNG-Bytes oder null)
//   saves  – Schlüssel: romId. Felder: romId, data (Battery-Save/SRAM als Bytes)
//            "<romId>#modul-sync": was zuletzt auf dem Modul lag (siehe cartsave.js). Felder: base, pending
//            "<romId>#sicherung-<Zeit>": gesicherter Stand vom Modul oder Handy. Felder: data, origin, savedAt
//            "<romId>#modul-backup": dasselbe aus Versionen vor 0.8.0

const DB_NAME = 'retrobase';
const DB_VERSION = 2;

let dbPromise = null;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('roms')) {
          const roms = db.createObjectStore('roms', { keyPath: 'id' });
          roms.createIndex('console', 'console', { unique: false });
        }
        if (!db.objectStoreNames.contains('states')) {
          const states = db.createObjectStore('states', { keyPath: 'key' });
          states.createIndex('romId', 'romId', { unique: false });
        }
        if (!db.objectStoreNames.contains('saves')) {
          db.createObjectStore('saves', { keyPath: 'romId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function run(storeName, mode, fn) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const result = fn(store);
        tx.oncomplete = () => resolve(result && result.result !== undefined ? result.result : undefined);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      })
  );
}

function getAll(storeName) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const req = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

function getOne(storeName, key) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const req = db.transaction(storeName, 'readonly').objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

// ---------- ROMs ----------

export async function listRoms(consoleId) {
  const all = await getAll('roms');
  return all
    .filter((r) => r.console === consoleId)
    .map(({ bytes, ...meta }) => meta)
    .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || a.title.localeCompare(b.title));
}

export async function getRom(id) {
  return getOne('roms', id);
}

export async function putRom(rom) {
  await run('roms', 'readwrite', (store) => store.put(rom));
}

export async function touchRom(id) {
  const rom = await getRom(id);
  if (rom) {
    rom.lastPlayed = Date.now();
    await putRom(rom);
  }
}

// Nur das Spiel löschen, alle Spielstände bleiben. Beim nächsten Einlesen passen sie wieder (gleiche ID).
export async function deleteRomOnly(id) {
  await run('roms', 'readwrite', (store) => store.delete(id));
}

// Alles, was in „saves“ zusätzlich zum Spielstand zu diesem Spiel gehört
const extraSaves = (romId) => IDBKeyRange.bound(`${romId}#`, `${romId}#\uffff`);

export async function deleteRom(id) {
  await deleteRomOnly(id);
  await run('saves', 'readwrite', (store) => store.delete(id));
  await run('saves', 'readwrite', (store) => store.delete(extraSaves(id)));
  const states = await listStates(id);
  await Promise.all(states.map((s) => deleteState(s.key)));
}

// ---------- Spielstände (Save-States) ----------

export async function listStates(romId) {
  const all = await getAll('states');
  return all.filter((s) => s.romId === romId).sort((a, b) => a.slot - b.slot);
}

export async function getState(romId, slot) {
  return getOne('states', `${romId}:${slot}`);
}

export async function putState(romId, slot, state, savedAt = Date.now(), shot = null) {
  const record = { key: `${romId}:${slot}`, romId, slot, savedAt, state, shot };
  await run('states', 'readwrite', (store) => store.put(record));
  return record;
}

export async function deleteState(key) {
  await run('states', 'readwrite', (store) => store.delete(key));
}

// ---------- Battery-Saves (SRAM) ----------

export async function getSave(romId) {
  const rec = await getOne('saves', romId);
  return rec ? rec.data : null;
}

export async function putSave(romId, data) {
  await run('saves', 'readwrite', (store) => store.put({ romId, data }));
}

// ---------- Abgleich mit dem Modul (siehe cartsave.js) ----------

export async function getCartSync(romId) {
  return (await getOne('saves', `${romId}#modul-sync`)) || null;
}

export async function putCartSync(romId, { base, pending }) {
  await run('saves', 'readwrite', (store) => store.put({ romId: `${romId}#modul-sync`, base, pending }));
}

// Gesicherte Stände, neueste zuerst
export async function listSaveBackups(romId) {
  const recs = await run('saves', 'readonly', (store) => store.getAll(extraSaves(romId)));
  return recs
    .filter((r) => r.data)
    .map((r) => ({ key: r.romId, data: r.data, origin: r.origin || 'cart', savedAt: r.savedAt || 0 }))
    .sort((a, b) => b.savedAt - a.savedAt);
}

// Legt eine Sicherung an, wenn es diesen Stand noch nicht als Sicherung gibt. origin: 'cart' oder 'phone'
export async function addSaveBackup(romId, data, origin) {
  const old = await listSaveBackups(romId);
  if (old.some((b) => b.data.length === data.length && b.data.every((v, i) => v === data[i]))) return;
  const savedAt = Math.max(Date.now(), (old[0]?.savedAt || 0) + 1); // Schlüssel muss eindeutig sein
  await run('saves', 'readwrite', (store) => store.put({ romId: `${romId}#sicherung-${savedAt}`, data, origin, savedAt }));
}

// ---------- Hilfsfunktionen ----------

export async function hashBytes(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Liest den Titel aus dem Header (Offset 0x134–0x143).
export function readHeaderTitle(bytes) {
  if (bytes.length < 0x144) return null;
  let title = '';
  for (let i = 0x134; i < 0x144; i++) {
    const c = bytes[i];
    if (c === 0) break;
    if (c >= 0x20 && c < 0x7f) title += String.fromCharCode(c);
  }
  return title.trim() || null;
}
