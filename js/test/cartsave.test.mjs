import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, writeCart, useCart, allowOverwrite, cartPart, canAutoSave } from '../cartsave.js';

const INFO = { title: 'TEST', globalChecksum: 1, logo: true, ram: 2048, battery: true, mapper: 'MBC5' };
const bytes = (fill, n = 2048) => new Uint8Array(n).fill(fill);
const pattern = (seed) => bytes(0).map((_, i) => (i * 7 + seed * 31 + (i >> 8)) & 0xff);

// Modul im Speicher. cutAfter: nach so vielen Bytes wird es beim Schreiben gezogen
function fakeCart(ram, info = INFO) {
  return {
    ram: ram.slice(), info: async () => info, writes: 0, cutAfter: null,
    async readRam() { return { bytes: this.ram.slice() }; },
    async writeRam(data) {
      this.writes++;
      if (this.cutAfter !== null) {
        this.ram.set(data.subarray(0, this.cutAfter));
        this.cutAfter = null;
        throw new Error('getrennt');
      }
      this.ram.set(data);
    },
  };
}

function fakeStore(save = null) {
  const s = { save, sync: null, backups: [] };
  return {
    s,
    getSave: async () => s.save, putSave: async (_, d) => { s.save = d; },
    getCartSync: async () => s.sync, putCartSync: async (_, v) => { s.sync = structuredClone(v); },
    addSaveBackup: async (_, data, origin) => {
      if (!s.backups.some((b) => Buffer.compare(b.data, data) === 0)) s.backups.push({ data: data.slice(), origin });
    },
  };
}
const eq = (a, b) => assert.equal(Buffer.compare(a, b), 0);

test('erster Kontakt sichert den Originalstand, danach wird geschrieben', async () => {
  const [old, next] = [pattern(1), pattern(2)];
  const cart = fakeCart(old);
  const store = fakeStore(old.slice());
  assert.equal((await compare(cart, store, 'x', INFO)).kind, 'same');
  await writeCart(cart, store, 'x', INFO, next);
  eq(cart.ram, next);
  eq(store.s.backups[0].data, old);
  assert.equal(store.s.sync.pending, null);
});

test('ohne vorherigen Abgleich wird nie überschrieben', async () => {
  const cart = fakeCart(pattern(1));
  await assert.rejects(writeCart(cart, fakeStore(), 'x', INFO, pattern(2)), (e) => e.foreign === true);
  eq(cart.ram, pattern(1));
});

test('verschiedene Stände sind ein Konflikt, der Modulstand wird gesichert', async () => {
  const cart = fakeCart(pattern(1));
  const store = fakeStore(pattern(2));
  assert.equal((await compare(cart, store, 'x', INFO)).kind, 'conflict');
  eq(store.s.backups[0].data, pattern(1));
  assert.equal(cart.writes, 0);
});

for (const cut of [1, 256, 700, 2047]) {
  test(`beim Schreiben gezogen nach ${cut} Bytes: Stand wird fertig geschrieben`, async () => {
    const [old, next] = [pattern(1), pattern(2)];
    const cart = fakeCart(old);
    const store = fakeStore(old.slice());
    await compare(cart, store, 'x', INFO);
    store.s.save = next;
    cart.cutAfter = cut;
    await assert.rejects(writeCart(cart, store, 'x', INFO, next));
    const again = await compare(cart, store, 'x', INFO);
    assert.equal(again.kind, 'phone');
    cart.cutAfter = Math.min(cut + 300, 2047); // und gleich nochmal gezogen
    await assert.rejects(writeCart(cart, store, 'x', INFO, again.phone));
    assert.equal((await compare(cart, store, 'x', INFO)).kind, 'phone');
    await writeCart(cart, store, 'x', INFO, next);
    eq(cart.ram, next);
    eq(store.s.backups[0].data, old);
  });
}

test('auf dem Originalgerät weitergespielt: Konflikt statt Überschreiben', async () => {
  const cart = fakeCart(pattern(1));
  const store = fakeStore(pattern(1));
  await compare(cart, store, 'x', INFO);
  cart.ram = pattern(3);
  store.s.save = pattern(2);
  await assert.rejects(writeCart(cart, store, 'x', INFO, pattern(2)), (e) => e.foreign);
  assert.equal((await compare(cart, store, 'x', INFO)).kind, 'conflict');
  eq(cart.ram, pattern(3));
});

test('anderes Modul wird nicht beschrieben', async () => {
  const cart = fakeCart(pattern(1), { ...INFO, title: 'ANDERES' });
  const store = fakeStore();
  await allowOverwrite(store, 'x', pattern(1));
  await assert.rejects(writeCart(cart, store, 'x', INFO, pattern(2)));
  assert.equal(cart.writes, 0);
});

test('Modulstand übernehmen sichert den Stand vom Handy und behält die Uhrzeit', async () => {
  const phone = new Uint8Array(2048 + 48).fill(9);
  const store = fakeStore(phone);
  await useCart(store, 'x', INFO, pattern(1));
  assert.equal(store.s.save.length, 2048 + 48);
  eq(cartPart(store.s.save, INFO), pattern(1));
  assert.equal(store.s.save[2050], 9);
  eq(store.s.backups[0].data, phone);
});

test('MBC2 vergleicht nur die unteren 4 Bit, unbekannte Mapper werden ausgelassen', () => {
  const info = { ...INFO, mapper: 'MBC2', ram: 512 };
  eq(cartPart(bytes(0x05, 512), info), bytes(0xf5, 512));
  assert.equal(cartPart(bytes(0, 100), info), null);
  assert.equal(canAutoSave(info), true);
  assert.equal(canAutoSave({ ...info, mapper: 'OTHER' }), false);
  assert.equal(canAutoSave({ ...info, battery: false }), false);
});
