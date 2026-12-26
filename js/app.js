// RetroBase – Haupt-App: Startscreen, Konsolen-Animation, Bibliothek, Spielansicht.
// Routing über den URL-Hash, damit der Zurück-Button (Android/Browser) funktioniert.

import * as db from './db.js';
import { createInput, KEYBOARD_HELP } from './input.js';
import { handheldCore } from './cores/handheld.js';
import { cubeCore } from './cores/cube.js';
import * as hull from './hull.js';
import { CartReader, isSupported as cartReaderSupported, onReaderPlugged } from './cartreader.js';

const CONSOLES = {
  hh: { core: handheldCore, label: 'Handheld', theme: 'thumb-hh', bootClass: 'hh', color: '#b8e05a', extensions: '.gb,.gbc', desc: 'Klassische Handheld-Spiele, inkl. Farbversion.' },
  cube: { core: cubeCore, label: 'Cube', theme: 'thumb-cube', bootClass: 'cube', color: '#8e7ad0', extensions: '.iso,.gcm,.rvz', desc: 'Würfel-Konsole mit Disc-Format (Core folgt).' },
};

const SLOTS = [1, 2, 3];

const app = document.getElementById('app');
const overlay = document.getElementById('overlay');

// ---------- Hilfsfunktionen ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toast(message, ms = 2300) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

function fmtDate(ts) {
  if (!ts) return '–';
  return new Date(ts).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
}

function fmtSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function setView(html) {
  app.innerHTML = html;
}

function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

// ---------- Router ----------

const SETTINGS_DEFAULT = { volume: 100, swap: false, size: 'm', vshift: 0, autohide: true, frame: false };

function getSettings() {
  try {
    return { ...SETTINGS_DEFAULT, ...JSON.parse(localStorage.getItem('rb-settings') || '{}') };
  } catch {
    return { ...SETTINGS_DEFAULT };
  }
}

function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  try {
    localStorage.setItem('rb-settings', JSON.stringify(next));
  } catch {
    /* nur für diese Sitzung */
  }
  return next;
}

// Layout-Einstellungen auf die Spielansicht übertragen
function applyLayout(gameEl) {
  if (!gameEl) return;
  const s = getSettings();
  gameEl.classList.toggle('swap', !!s.swap);
  gameEl.classList.toggle('show-frame', !!s.frame);
  gameEl.classList.remove('size-s', 'size-m', 'size-l');
  gameEl.classList.add('size-' + s.size);
  gameEl.style.setProperty('--vshift', s.vshift + 'vh');
}

const AUTO_SLOT = 0; // Auto-Speicherstand, getrennt von den Slots 1–3
const AUTOSAVE_MS = 5 * 60 * 1000;

let currentSession = null; // { romId, core, input, canvas }

async function render() {
  const hash = location.hash || '#/';
  const parts = hash.replace(/^#\/?/, '').split('/');

  if (currentSession && !(parts[0] === 'play' && parts[1] === currentSession.romId)) {
    await endSession();
  }

  if (parts[0] === 'play' && parts[1]) {
    return renderGame(parts[1]);
  }
  if (CONSOLES[parts[0]]) {
    return renderLibrary(parts[0]);
  }
  return renderStart();
}

window.addEventListener('hashchange', render);

// ---------- Startscreen ----------

function renderStart() {
  document.body.classList.remove('in-game');
  setView(`
    <div class="brand">
      <div class="logo">RetroBase</div>
      <p>Wähle eine Konsole</p>
    </div>
    <div class="console-grid">
      ${Object.entries(CONSOLES)
        .map(
          ([id, c]) => `
        <button class="console-card" data-console="${id}">
          <div class="console-thumb ${c.theme}">${id === 'hh' ? '<div class="screen"></div>' : '<div class="cube"></div>'}</div>
          <div class="name">${esc(c.label)}</div>
          <div class="desc">${esc(c.desc)}</div>
          <span class="badge ${c.core.available ? 'ok' : ''}">${c.core.available ? 'Verfügbar' : 'Bald verfügbar'}</span>
        </button>`
        )
        .join('')}
    </div>
  `);

  app.querySelectorAll('[data-console]').forEach((btn) => {
    btn.addEventListener('click', () => playBoot(btn.dataset.console));
  });
}

// ---------- Startanimation ----------

function playBoot(consoleId) {
  const c = CONSOLES[consoleId];
  overlay.hidden = false;
  overlay.className = 'boot';
  overlay.style.setProperty('--boot-color', c.color);
  overlay.innerHTML = `
    <div class="device">
      <div class="body ${c.bootClass}">
        <div class="screen-glow"></div>
        <div class="led"></div>
      </div>
      <div class="name">${esc(c.label.toUpperCase())}</div>
    </div>`;

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    overlay.hidden = true;
    overlay.className = 'overlay';
    overlay.innerHTML = '';
    overlay.onclick = null;
    go(`#/${consoleId}`);
  };
  overlay.onclick = finish; // Tippen überspringt die Animation
  setTimeout(finish, 2700);
}

// ---------- Bibliothek ----------

async function renderLibrary(consoleId) {
  const c = CONSOLES[consoleId];
  const roms = c.core.available ? await db.listRoms(consoleId) : [];

  setView(`
    <div class="toolbar">
      <div class="left">
        <button class="btn ghost" id="back">← Konsolen</button>
      </div>
      <div class="right">
        <h1 style="margin:0">${esc(c.label)}</h1>
      </div>
      <div class="right">
        ${consoleId === 'hh' ? '<button class="btn" id="hull">Hülle</button><button class="btn" id="cart">Modul lesen</button>' : ''}
        <button class="btn primary" id="add" ${c.core.available ? '' : 'disabled'}>+ ROM hinzufügen</button>
        <input type="file" id="file" accept="${c.extensions}" multiple hidden>
      </div>
    </div>

    ${c.core.available ? '' : `<div class="notice">Der ${esc(c.label)}-Core ist noch nicht verfügbar. Sobald er fertig ist, kannst du hier ROMs hinzufügen.</div>`}

    <input class="search" id="search" type="search" placeholder="Suchen …" ${c.core.available ? '' : 'disabled'}>
    <ul class="rom-list" id="list"></ul>
    <div class="notice">
      Tastatur: ${KEYBOARD_HELP.map(([k, v]) => `<b>${esc(k)}</b> = ${esc(v)}`).join(' · ')}.
      Gamepad wird automatisch erkannt. ROMs und Spielstände bleiben nur auf diesem Gerät.
    </div>
  `);

  document.getElementById('back').onclick = () => go('#/');
  const fileInput = document.getElementById('file');
  document.getElementById('add').onclick = () => fileInput.click();
  const cartBtn = document.getElementById('cart');
  if (cartBtn) cartBtn.onclick = () => openCartReader(consoleId);
  const hullBtn = document.getElementById('hull');
  if (hullBtn) hullBtn.onclick = openHull;
  fileInput.onchange = () => importFiles(consoleId, fileInput.files);

  const list = document.getElementById('list');
  const search = document.getElementById('search');

  const drawList = (filter = '') => {
    const f = filter.trim().toLowerCase();
    const shown = roms.filter((r) => !f || r.title.toLowerCase().includes(f) || r.fileName.toLowerCase().includes(f));
    if (!roms.length) {
      list.innerHTML = `<li class="empty">Noch keine ROMs. Füge oben eine Datei hinzu.</li>`;
      return;
    }
    if (!shown.length) {
      list.innerHTML = `<li class="empty">Keine Treffer.</li>`;
      return;
    }
    list.innerHTML = shown
      .map(
        (r) => `
        <li class="rom-item">
          <div class="info">
            <div class="title">${esc(r.title)}</div>
            <div class="meta">${esc(r.fileName)} · ${fmtSize(r.size)} · zuletzt: ${fmtDate(r.lastPlayed)}</div>
          </div>
          <button class="btn" data-del="${r.id}" aria-label="Entfernen" title="Entfernen">🗑</button>
          <button class="btn primary" data-play="${r.id}">Spielen</button>
        </li>`
      )
      .join('');
    list.querySelectorAll('[data-play]').forEach((b) => (b.onclick = () => go(`#/play/${b.dataset.play}`)));
    list.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => removeRom(consoleId, b.dataset.del)));
  };

  search.oninput = () => drawList(search.value);
  drawList();
}

async function importFiles(consoleId, files) {
  const c = CONSOLES[consoleId];
  const allowed = c.extensions.split(',').map((e) => e.trim().toLowerCase());
  let added = 0;
  let skipped = 0;

  for (const file of files) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!allowed.includes(`.${ext}`)) {
      skipped++;
      continue;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const id = await db.hashBytes(bytes);
    if (await db.getRom(id)) {
      skipped++;
      continue;
    }
    const title = (consoleId === 'hh' && db.readHeaderTitle(bytes)) || file.name.replace(/\.[^.]+$/, '');
    await db.putRom({
      id,
      console: consoleId,
      title,
      fileName: file.name,
      size: bytes.length,
      bytes,
      addedAt: Date.now(),
      lastPlayed: 0,
    });
    added++;
  }

  toast(`${added} hinzugefügt${skipped ? `, ${skipped} übersprungen` : ''}`);
  renderLibrary(consoleId);
}

async function removeRom(consoleId, id) {
  const rom = await db.getRom(id);
  if (!rom) return;
  if (!confirm(`„${rom.title}“ inkl. Spielständen von diesem Gerät entfernen?`)) return;
  await db.deleteRom(id);
  toast('Entfernt');
  renderLibrary(consoleId);
}

// ---------- Modul lesen (Pico-Modul-Leser per USB) ----------

let cartReader = null; // offene Verbindung, bleibt bestehen, solange der Leser steckt

function cartFileName(info) {
  const base = (info.title || 'Modul').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || 'Modul';
  return `${base}.${info.cgb & 0x80 ? 'gbc' : 'gb'}`;
}

// Sucht ein Spiel in der Bibliothek, das zum Modul passt (Titel und Prüfsumme aus dem Header)
async function findRomForCart(consoleId, info) {
  for (const meta of await db.listRoms(consoleId)) {
    const rom = await db.getRom(meta.id);
    const b = rom?.bytes;
    if (!b || b.length < 0x150) continue;
    const sum = (b[0x14e] << 8) | b[0x14f];
    if (sum === info.globalChecksum && db.readHeaderTitle(b) === (info.title || null)) return rom;
  }
  return null;
}

const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

async function openCartReader(consoleId) {
  const el = sheet(`
    <h2>Modul lesen</h2>
    <div id="cr-body"></div>
    <div class="row"><button class="btn ghost" id="cr-close">Schließen</button></div>
  `);
  const body = el.querySelector('#cr-body');
  let busy = false;
  const isOpen = () => document.body.contains(body);
  const onGone = () => {
    if (!isOpen()) return cartListeners.delete(onGone);
    if (!busy) showConnect();
  };
  cartListeners.add(onGone);
  overlay.onclick = (e) => {
    if (e.target !== overlay || busy) return;
    closeSheet();
    renderLibrary(consoleId);
  };
  el.querySelector('#cr-close').onclick = () => {
    if (busy) return toast('Bitte warten, bis der Vorgang fertig ist');
    closeSheet();
    renderLibrary(consoleId);
  };

  const progress = (label) => {
    body.innerHTML = `
      <p>${esc(label)}</p>
      <div class="progress"><div class="bar" id="cr-bar"></div></div>
      <p class="muted" id="cr-pct">0 %</p>`;
    const bar = body.querySelector('#cr-bar');
    const pct = body.querySelector('#cr-pct');
    return (done, total) => {
      const p = total ? Math.floor((done / total) * 100) : 0;
      bar.style.width = p + '%';
      pct.textContent = `${p} % · ${fmtSize(done)} von ${fmtSize(total)}`;
    };
  };

  const fail = (err) => {
    console.error(err);
    body.innerHTML = `<div class="notice error">${esc(err.message || err)}</div>
      <div class="row"><button class="btn primary" id="cr-retry">Nochmal</button></div>`;
    body.querySelector('#cr-retry').onclick = showCart;
  };

  // Ablauf mit Sperre, damit niemand das Fenster mitten im Lesen schließt
  const task = async (fn) => {
    busy = true;
    try {
      await fn();
    } catch (err) {
      if (isOpen()) fail(err);
    } finally {
      busy = false;
    }
  };

  function showConnect() {
    if (!cartReaderSupported()) {
      body.innerHTML = `<div class="notice">Dieser Browser kann nicht auf USB-Geräte zugreifen. Bitte RetroBase in Chrome öffnen (Android oder Computer).</div>`;
      return;
    }
    body.innerHTML = `
      <p>Steck den Modul-Leser (Pico mit Spielmodul) per USB an und tippe auf <b>Verbinden</b>.
      Der Browser fragt dann, ob RetroBase auf das Gerät zugreifen darf.</p>
      <div class="row"><button class="btn primary" id="cr-connect">Verbinden</button></div>`;
    body.querySelector('#cr-connect').onclick = () =>
      task(async () => {
        body.querySelector('#cr-connect').disabled = true;
        await cartWatch.pending; // läuft gerade eine automatische Verbindung?
        if (cartReader) return showCart();
        try {
          setCartReader(await CartReader.connect());
        } catch (err) {
          // Abbruch in der Geräteauswahl ist kein Fehler
          if (err?.name === 'NotFoundError') return showConnect();
          throw err;
        }
        await showCart();
      });
  }

  async function showCart() {
    if (!cartReader) return showConnect();
    body.innerHTML = '<p class="muted">Modul wird erkannt …</p>';
    let info;
    try {
      info = await cartReader.info();
    } catch (err) {
      return fail(err);
    }
    if (!info.logo) {
      body.innerHTML = `
        <div class="notice error">Kein Modul erkannt. Steckt das Modul richtig im Schacht?</div>
        <div class="row">
          <button class="btn primary" id="cr-again">Nochmal</button>
          <button class="btn" id="cr-test">Verdrahtung prüfen</button>
        </div>
        <pre class="cr-log" id="cr-log" hidden></pre>`;
      body.querySelector('#cr-again').onclick = showCart;
      body.querySelector('#cr-test').onclick = () =>
        task(async () => {
          const log = body.querySelector('#cr-log');
          log.hidden = false;
          log.textContent = 'Prüfe …';
          const res = await cartReader.test();
          log.textContent = res.lines.join('\n');
        });
      return;
    }

    cartWatch.lastKey = cartKey(info); // dieses Modul nicht danach noch automatisch starten
    const local = await findRomForCart(consoleId, info);
    const hasSave = info.ram > 0;
    body.innerHTML = `
      <div class="slot">
        <div class="t">${esc(info.title || 'Unbekanntes Spiel')}</div>
        <div class="m">${esc(info.mapper)} · Spiel ${fmtSize(info.rom)} · ${hasSave ? `Spielstand ${fmtSize(info.ram)}${info.battery ? ' mit Batterie' : ''}` : 'kein Spielstand-Speicher'}</div>
        <div class="m">${local ? 'Schon in deiner Bibliothek' : 'Noch nicht in deiner Bibliothek'}</div>
      </div>
      <div class="row" style="margin-top:10px">
        ${local ? '<button class="btn primary" id="cr-play">Spielen</button>' : '<button class="btn primary" id="cr-dump">Spiel einlesen</button>'}
        ${local && hasSave ? '<button class="btn" id="cr-pull">Spielstand vom Modul holen</button>' : ''}
        ${local && hasSave ? '<button class="btn" id="cr-push">Spielstand aufs Modul schreiben</button>' : ''}
        ${local ? '<button class="btn" id="cr-dump">Spiel neu einlesen</button>' : ''}
      </div>
      <div class="setting"><label><input type="checkbox" id="cr-auto" ${cartAutoStart() ? 'checked' : ''}> Eingestecktes Modul automatisch starten</label></div>
      <p class="muted">Firmware ${esc(cartReader.firmware)} · Spielstände bleiben auf dem Modul, bis du sie ausdrücklich zurückschreibst.</p>`;
    body.querySelector('#cr-auto').onchange = (e) => setPref('rb-cart-auto', e.target.checked);

    const playBtn = body.querySelector('#cr-play');
    if (playBtn) playBtn.onclick = () => {
      closeSheet();
      playFromCart(local.id, cartWatch.lastKey);
    };
    body.querySelector('#cr-dump').onclick = () => task(() => dumpGame(info));
    const pull = body.querySelector('#cr-pull');
    if (pull) pull.onclick = () => task(() => pullSave(local).then((msg) => done(local, msg)));
    const push = body.querySelector('#cr-push');
    if (push) push.onclick = () => task(() => pushSave(local, info));
  }

  async function dumpGame(info, force = false) {
    const { bytes, checksumOk } = await cartReader.readRom(progress(`„${info.title}“ wird gelesen …`));
    if (checksumOk === false && !force) {
      body.innerHTML = `
        <div class="notice error">Die Prüfsumme des Spiels stimmt nicht. Meist war ein Kontakt kurz weg.
        Modul einmal neu einstecken und nochmal lesen. Manche Nachbau-Module haben aber auch eine falsche Prüfsumme.</div>
        <div class="row">
          <button class="btn primary" id="cr-again">Nochmal lesen</button>
          <button class="btn" id="cr-keep">Trotzdem übernehmen</button>
        </div>`;
      body.querySelector('#cr-again').onclick = () => task(() => dumpGame(info));
      body.querySelector('#cr-keep').onclick = () => task(() => storeGame(info, bytes));
      return;
    }
    await storeGame(info, bytes);
  }

  async function storeGame(info, bytes) {
    const id = await db.hashBytes(bytes);
    let rom = await db.getRom(id);
    if (!rom) {
      rom = {
        id,
        console: consoleId,
        title: db.readHeaderTitle(bytes) || info.title || 'Modul',
        fileName: cartFileName(info),
        size: bytes.length,
        bytes,
        addedAt: Date.now(),
        lastPlayed: 0,
        source: 'cart',
      };
      await db.putRom(rom);
    }
    let msg = `„${rom.title}“ ist in deiner Bibliothek.`;
    if (info.ram > 0) msg += ' ' + (await pullSave(rom));
    done(rom, msg);
  }

  // Spielstand vom Modul aufs Handy. Fragt nach, bevor ein anderer Spielstand ersetzt wird.
  async function pullSave(rom) {
    const { bytes } = await cartReader.readRam(progress('Spielstand wird gelesen …'));
    const current = await db.getSave(rom.id);
    if (current && sameBytes(current.subarray(0, bytes.length), bytes)) return 'Der Spielstand ist schon auf dem neuesten Stand.';
    if (current && !confirm('Auf diesem Handy gibt es schon einen Spielstand für dieses Spiel. Durch den Spielstand vom Modul ersetzen?')) {
      return 'Der Spielstand auf dem Handy wurde behalten.';
    }
    await db.putSave(rom.id, bytes);
    return 'Der Spielstand vom Modul wurde übernommen.';
  }

  async function pushSave(rom, info) {
    const save = await db.getSave(rom.id);
    if (!save) throw new Error('Auf diesem Handy gibt es noch keinen Spielstand für dieses Spiel.');
    if (save.length < info.ram) throw new Error('Der Spielstand auf dem Handy passt nicht zu diesem Modul.');
    if (!confirm('Den Spielstand auf dem Modul mit dem vom Handy überschreiben? Der bisherige Stand des Moduls wird vorher auf dem Handy gesichert.')) return;
    // Bisherigen Modul-Spielstand sichern, falls etwas schiefgeht
    const old = await cartReader.readRam(progress('Spielstand vom Modul wird gesichert …'));
    await db.putSave(`${rom.id}#modul-backup`, old.bytes);
    await cartReader.writeRam(save.subarray(0, info.ram), progress('Spielstand wird aufs Modul geschrieben …'));
    // Gegenprobe: zurücklesen und vergleichen
    const check = await cartReader.readRam(progress('Spielstand wird geprüft …'));
    const expected = save.subarray(0, info.ram);
    const ok = info.mapper === 'MBC2' ? check.bytes.every((v, i) => (v & 0x0f) === (expected[i] & 0x0f)) : sameBytes(check.bytes, expected);
    if (!ok) throw new Error('Der Spielstand auf dem Modul weicht nach dem Schreiben ab. Die alte Version liegt als Sicherung auf dem Handy.');
    done(rom, 'Der Spielstand ist jetzt auf dem Modul.');
  }

  function done(rom, msg) {
    body.innerHTML = `
      <div class="notice ok">${esc(msg)}</div>
      <div class="row">
        <button class="btn primary" id="cr-play">Jetzt spielen</button>
        <button class="btn" id="cr-back">Zurück zum Modul</button>
      </div>`;
    body.querySelector('#cr-play').onclick = () => {
      closeSheet();
      playFromCart(rom.id, cartWatch.lastKey);
    };
    body.querySelector('#cr-back').onclick = showCart;
  }

  if (cartWatch.pending) {
    body.innerHTML = '<p class="muted">Verbinde …</p>';
    await cartWatch.pending;
  }
  if (cartReader) await showCart();
  else showConnect();
}

// ---------- Modul automatisch erkennen und starten ----------
// Ein schon einmal freigegebener Modul-Leser wird ohne Nachfrage verbunden (beim Öffnen der App
// und beim Anstecken). Danach fragt die App alle paar Sekunden, welches Modul steckt. Ein neu
// erkanntes Modul startet wie beim Game Boy: kurze Startanimation, dann läuft das Spiel.

const CART_POLL_MS = 2000;
const cartWatch = { pending: null, lastKey: undefined, booting: false };
const cartListeners = new Set(); // werden aufgerufen, wenn der Leser getrennt wird

const cartKey = (info) => (info?.logo ? `${info.title}|${info.globalChecksum}` : null);
const cartAutoStart = () => getPref('rb-cart-auto', true);

function setCartReader(reader) {
  cartReader = reader;
  cartWatch.lastKey = undefined;
  reader.onDisconnect = () => {
    if (cartReader === reader) cartReader = null;
    cartWatch.lastKey = undefined;
    toast('Modul-Leser getrennt');
    cartListeners.forEach((fn) => fn());
  };
}

// Läuft höchstens einmal gleichzeitig; „Modul lesen“ wartet darauf, damit nie zwei Verbindungen entstehen.
function cartReconnect() {
  if (cartReader || !cartReaderSupported()) return Promise.resolve();
  if (!cartWatch.pending) {
    cartWatch.pending = CartReader.reconnect()
      .then((reader) => {
        if (reader && !cartReader) setCartReader(reader);
      })
      .catch((err) => console.warn('Modul-Leser: automatische Verbindung fehlgeschlagen', err))
      .finally(() => {
        cartWatch.pending = null;
      });
  }
  return cartWatch.pending;
}

// Ein vom Modul gestartetes Spiel merkt sich das Modul; wird es gezogen, endet das Spiel.
function playFromCart(romId, key) {
  cartWatch.start = key ? { romId, key } : null;
  go(`#/play/${romId}`);
}

function takeCartStart(romId) {
  const start = cartWatch.start;
  cartWatch.start = null;
  return start?.romId === romId ? start.key : null;
}

const CART_PULL_MISSES = 2; // zweimal hintereinander fehlend (2–4 s), damit ein Wackler das Spiel nicht beendet

async function checkCartStillThere(s) {
  let present = false;
  if (cartReader) {
    try {
      present = cartKey(await cartReader.info()) === s.cartKey;
    } catch {
      present = false;
    }
  }
  if (currentSession !== s) return;
  if (present) {
    s.cartMisses = 0;
    return;
  }
  s.cartMisses = (s.cartMisses || 0) + 1;
  if (s.cartMisses < CART_PULL_MISSES) return;
  cartWatch.lastKey = cartReader ? null : undefined; // erneutes Einstecken startet wieder
  closeSheet();
  go(`#/${s.consoleId}`); // endSession sichert Auto-Speicherstand und Spielstand
  toast('Modul entfernt. Spiel beendet, Spielstand gesichert.', 3500);
}

async function cartPoll() {
  if (currentSession?.cartKey) {
    if (!cartWatch.checking) {
      cartWatch.checking = true;
      try {
        await checkCartStillThere(currentSession);
      } finally {
        cartWatch.checking = false;
      }
    }
    return;
  }
  // Nicht stören, solange ein Spiel läuft, ein Fenster offen ist oder gerade gestartet wird
  if (!cartReader || cartWatch.booting) return;
  // Läuft schon ein Spiel (z. B. nach Neuladen der Seite), das steckende Modul nur merken, nicht starten
  const quiet = currentSession || !overlay.hidden;
  if (quiet && cartWatch.lastKey !== undefined) return;
  let info;
  try {
    info = await cartReader.info();
  } catch {
    return;
  }
  const key = cartKey(info);
  if (key === cartWatch.lastKey) return;
  cartWatch.lastKey = key;
  if (!key || quiet) return;
  if (currentSession || !overlay.hidden) return;
  if (cartAutoStart()) cartBoot(info);
  else toast(`Modul erkannt: ${info.title}. „Modul lesen“ zum Spielen.`);
}

function initCartWatch() {
  if (!cartReaderSupported()) return;
  cartReconnect();
  onReaderPlugged(() => setTimeout(cartReconnect, 300));
  setInterval(cartPoll, CART_POLL_MS);
}

// Startanimation mit dem Spielnamen. Liest das Spiel beim ersten Mal ein und startet es dann.
async function cartBoot(info) {
  const consoleId = 'hh';
  const c = CONSOLES[consoleId];
  cartWatch.booting = true;
  const startedAt = Date.now();
  let cancelled = false;
  let startNow = null; // wird gesetzt, sobald das Spiel bereit ist

  overlay.hidden = false;
  overlay.className = 'boot cart';
  overlay.style.setProperty('--boot-color', c.color);
  overlay.innerHTML = `
    <div class="device">
      <div class="body ${c.bootClass}">
        <div class="screen-glow"></div>
        <div class="led"></div>
      </div>
      <div class="name">${esc((info.title || 'Modul').toUpperCase())}</div>
    </div>
    <div class="cart-boot">
      <p class="muted" id="cb-status">Modul erkannt</p>
      <div class="progress" id="cb-progress" hidden><div class="bar" id="cb-bar"></div></div>
      <button class="btn ghost" id="cb-cancel">Abbrechen</button>
    </div>`;
  const status = overlay.querySelector('#cb-status');
  const finish = () => {
    cartWatch.booting = false;
    overlay.hidden = true;
    overlay.className = 'overlay';
    overlay.innerHTML = '';
    overlay.onclick = null;
  };
  overlay.querySelector('#cb-cancel').onclick = (e) => {
    e.stopPropagation();
    cancelled = true;
    finish();
  };
  // Antippen startet sofort, sobald das Spiel bereit ist (und gibt nebenbei den Ton frei)
  overlay.onclick = () => startNow?.();

  try {
    let rom = await findRomForCart(consoleId, info);
    if (!rom) {
      status.textContent = 'Spiel wird aufs Handy kopiert …';
      const bar = overlay.querySelector('#cb-bar');
      overlay.querySelector('#cb-progress').hidden = false;
      const onProgress = (done, total) => {
        bar.style.width = Math.floor((done / total) * 100) + '%';
      };
      const { bytes, checksumOk } = await cartReader.readRom(onProgress);
      if (cancelled) return;
      if (checksumOk === false) {
        throw new Error('Das Spiel wurde nicht sauber gelesen. Modul neu einstecken oder über „Modul lesen“ einlesen.');
      }
      const id = await db.hashBytes(bytes);
      rom = (await db.getRom(id)) || {
        id,
        console: consoleId,
        title: db.readHeaderTitle(bytes) || info.title || 'Modul',
        fileName: cartFileName(info),
        size: bytes.length,
        bytes,
        addedAt: Date.now(),
        lastPlayed: 0,
        source: 'cart',
      };
      await db.putRom(rom);
      // Beim ersten Einlesen kommt der Spielstand vom Modul mit. Einen vorhandenen Stand
      // auf dem Handy ersetzt der Autostart nie, das geht nur über „Modul lesen“.
      if (info.ram > 0 && !(await db.getSave(rom.id))) {
        status.textContent = 'Spielstand wird kopiert …';
        const save = await cartReader.readRam(onProgress);
        if (cancelled) return;
        await db.putSave(rom.id, save.bytes);
      }
    }
    if (cancelled) return;
    overlay.querySelector('#cb-progress').hidden = true;
    status.textContent = 'Tippen zum Starten';
    await new Promise((resolve) => {
      startNow = resolve;
      setTimeout(resolve, Math.max(0, 2700 - (Date.now() - startedAt)));
    });
    if (cancelled) return;
    finish();
    playFromCart(rom.id, cartKey(info));
  } catch (err) {
    if (cancelled) return;
    console.error(err);
    status.textContent = err.message || String(err);
    status.classList.add('error');
    overlay.querySelector('#cb-progress').hidden = true;
    overlay.querySelector('#cb-cancel').textContent = 'Schließen';
    overlay.onclick = null;
  }
}

// ---------- Spielansicht ----------

// ---------- Einstellungen (nur auf diesem Gerät) ----------

function getPref(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

function setPref(key, on) {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    /* nur für diese Sitzung */
  }
}

// ---------- Spielansicht ----------

async function renderGame(romId) {
  const rom = await db.getRom(romId);
  if (!rom) {
    toast('ROM nicht gefunden');
    return go('#/');
  }
  const c = CONSOLES[rom.console];
  const coarse = matchMedia('(pointer: coarse)').matches;
  document.body.classList.add('in-game');

  overlay.hidden = true;
  const fsButton = '<button class="btn" id="fs" title="Vollbild" aria-label="Vollbild">⛶</button>';
  setView(`
    <div class="game${coarse ? '' : ' controls-hidden'}" id="game">
      <div class="game-bar">
        <button class="btn ghost" id="exit" aria-label="Zurück">←</button>
        <div class="title">${esc(rom.title)}</div>
        ${fsButton}
        <button class="btn" id="ctl-toggle" title="Steuerung ein-/ausblenden" aria-label="Steuerung ein-/ausblenden">🎮</button>
        <button class="btn" id="switch" title="Schnellwechsel">⇆</button>
        <button class="btn" id="menu" title="Menü">☰</button>
      </div>
      <div class="play" id="controls">
        <div class="screen-wrap" id="screen">
          <div class="game-canvas-holder"><canvas id="game-canvas" width="${c.core.width}" height="${c.core.height}"></canvas></div>
          <div class="diag hidden" id="diag"></div>
        </div>
        <div class="dpad-wrap ctl">
          <div class="dpad">
            <button class="pad-btn up" data-btn="up" aria-label="Oben">▲</button>
            <button class="pad-btn left" data-btn="left" aria-label="Links">◀</button>
            <div class="pad-btn center"></div>
            <button class="pad-btn right" data-btn="right" aria-label="Rechts">▶</button>
            <button class="pad-btn down" data-btn="down" aria-label="Unten">▼</button>
          </div>
        </div>
        <div class="pills ctl">
          <button class="pad-btn pill" data-btn="select">Select</button>
          <button class="pad-btn pill" data-btn="start">Start</button>
          <button class="pad-btn pill" id="mute" aria-pressed="false">Ton</button>
        </div>
        <div class="ab ctl">
          <button class="pad-btn round" data-btn="b" aria-label="B">B</button>
          <button class="pad-btn round" data-btn="a" aria-label="A">A</button>
        </div>
      </div>
    </div>
  `);

  const gameEl = document.getElementById('game');
  applyLayout(gameEl);
  c.core.setVolume?.(getSettings().volume / 100);
  const screenEl = document.getElementById('screen');
  const controlsVisible = () => !gameEl.classList.contains('controls-hidden');
  const setControls = (visible) => gameEl.classList.toggle('controls-hidden', !visible);

  document.getElementById('exit').onclick = () => go('#/' + rom.console);
  document.getElementById('switch').onclick = () => openSwitcher(rom);
  document.getElementById('menu').onclick = () => openMenu(rom);
  document.getElementById('ctl-toggle').onclick = () => {
    if (!hull.isActive()) return setControls(!controlsVisible());
    // Handy ist nicht (mehr) in der Hülle: zurück zu den Touch-Tasten
    hull.setOn(false);
    setControls(true);
    toast('Hüllen-Modus aus. Einschalten im Menü ☰');
  };

  const cleanups = [];

  // Vollbild: blendet die obere Leiste aus. Wo der Browser es erlaubt, wird zusätzlich echtes Vollbild genutzt.
  // Auf dem iPhone fehlt die Vollbild-Schnittstelle, dort wirkt nur der Leisten-Modus.
  const fsBtn = document.getElementById('fs');
  const syncFs = () => {
    const on = gameEl.classList.contains('immersive');
    fsBtn.classList.toggle('active', on);
    fsBtn.title = on ? 'Vollbild beenden' : 'Vollbild';
  };
  // Ton-Knopf wandert im Vollbild und im Hüllen-Modus in die Leiste oben rechts, sonst zu Select und Start
  const placeMute = () => {
    const inBar = gameEl.classList.contains('immersive') || hull.isActive();
    if (inBar) gameEl.querySelector('.game-bar').insertBefore(muteBtn, document.getElementById('menu'));
    else gameEl.querySelector('.pills').appendChild(muteBtn);
    muteBtn.classList.toggle('bar-mute', inBar);
  };
  const setImmersive = async (on) => {
    gameEl.classList.toggle('immersive', on);
    placeMute();
    try {
      if (on && document.fullscreenEnabled && !document.fullscreenElement) await document.documentElement.requestFullscreen();
      if (!on && document.fullscreenElement) await document.exitFullscreen();
    } catch (err) {
      console.warn(err);
    }
    syncFs();
  };
  fsBtn.onclick = () => setImmersive(!gameEl.classList.contains('immersive'));
  // Wird das Vollbild über den Browser beendet (z. B. Zurück-Geste), auch den Leisten-Modus zurücksetzen
  const onFsChange = () => {
    if (!document.fullscreenElement && gameEl.classList.contains('immersive')) gameEl.classList.remove('immersive');
    placeMute();
    syncFs();
  };
  document.addEventListener('fullscreenchange', onFsChange);
  cleanups.push(() => document.removeEventListener('fullscreenchange', onFsChange));

  // Ton stumm schalten (bleibt über Spiele hinweg erhalten)
  let muted = getPref('rb-mute', false);
  const muteBtn = document.getElementById('mute');
  const applyMute = () => {
    muteBtn.classList.toggle('active', muted);
    muteBtn.textContent = muted ? 'Stumm' : 'Ton';
    muteBtn.setAttribute('aria-pressed', String(muted));
    try {
      c.core.setMuted?.(muted);
    } catch (err) {
      console.warn(err);
    }
  };
  muteBtn.onclick = () => {
    muted = !muted;
    setPref('rb-mute', muted);
    applyMute();
  };
  applyMute();

  // Hüllen-Modus kann im laufenden Spiel an- und ausgehen (Menü, Drehen des Handys)
  const applyHull = () => {
    placeMute();
    input.releaseAll();
  };

  // Eingabe und Core starten
  const canvas = document.getElementById('game-canvas');
  const diagEl = document.getElementById('diag');

  // Diagnose: Zeit von Tastendruck bis zum nächsten gerenderten Bild
  const diag = { pendingInputAt: null, lastLatency: null, frames: 0, presses: 0, wasAnyPressed: false, timer: null };

  const input = createInput({
    onChange: (state) => {
      const anyPressed = Object.values(state).some(Boolean);
      if (anyPressed && !diag.wasAnyPressed) {
        diag.pendingInputAt = performance.now();
        diag.presses++;
      }
      diag.wasAnyPressed = anyPressed;
      c.core.setJoypad(state);
    },
    // Tastatur oder Controller: Steuerung ausblenden, falls gewünscht
    onSource: (src) => {
      if ((src === 'keyboard' || src === 'gamepad') && getSettings().autohide) setControls(false);
    },
  });
  input.start();
  cleanups.push(input.bindPadButtons(document.getElementById('controls'), hull));
  placeMute();
  cleanups.push(hull.onChange(applyHull));
  hull.lockPortrait();
  cleanups.push(hull.unlockOrientation);

  // Auf dem Touchscreen antippen blendet die Steuerung wieder ein
  const onScreenTap = (e) => {
    if (e.pointerType === 'touch' && !controlsVisible()) setControls(true);
  };
  screenEl.addEventListener('pointerdown', onScreenTap);
  cleanups.push(() => screenEl.removeEventListener('pointerdown', onScreenTap));

  // Audio beim ersten Tippen/Drücken freigeben (Browser-Vorgabe)
  const unlock = () => c.core.unlockAudio();
  window.addEventListener('pointerdown', unlock, { once: true, capture: true });
  window.addEventListener('keydown', unlock, { once: true, capture: true });

  currentSession = { romId, core: c.core, input, canvas, consoleId: rom.console, diag, diagEl, unlock, cleanups, cartKey: takeCartStart(romId) };
  if (isDiagOn()) startDiag();
  currentSession.autosave = setInterval(autoSave, AUTOSAVE_MS);

  try {
    await c.core.init(canvas, {
      onContextLost: () => recoverGraphics(romId),
      onFrame: () => {
        diag.frames++;
        if (diag.pendingInputAt !== null) {
          diag.lastLatency = performance.now() - diag.pendingInputAt;
          diag.pendingInputAt = null;
        }
      },
    });
    await c.core.load(new Uint8Array(rom.bytes), romId);
    await resumeAfterRecovery(romId, c.core);
    applyMute();
    await db.touchRom(romId);
  } catch (err) {
    console.error(err);
    toast('Start fehlgeschlagen: ' + (err.message || err));
  }
}

// ---------- Grafik-Absturz ----------
// Nach einem verlorenen WebGL-Kontext: Spielstand sichern, Seite neu laden und genau dort weitermachen.

const RECOVER_KEY = 'rb-gl-recover';

async function recoverGraphics(romId) {
  let last = null;
  try {
    last = JSON.parse(sessionStorage.getItem(RECOVER_KEY) || 'null');
  } catch {
    /* ignorieren */
  }
  // Nur einmal pro Minute automatisch neu laden, sonst Endlosschleife, wenn Chrome die Grafik sperrt
  if (last && Date.now() - last.at < 60000) {
    toast('Die Grafik des Handys ist abgestürzt. Bitte Chrome ganz schließen und neu öffnen.', 8000);
    return;
  }
  toast('Grafik abgestürzt, starte neu …');
  if (currentSession?.romId === romId) await autoSave();
  try {
    sessionStorage.setItem(RECOVER_KEY, JSON.stringify({ romId, at: Date.now() }));
  } catch {
    /* ohne Speicher trotzdem neu laden */
  }
  location.reload();
}

async function resumeAfterRecovery(romId, core) {
  let info = null;
  try {
    info = JSON.parse(sessionStorage.getItem(RECOVER_KEY) || 'null');
  } catch {
    return;
  }
  if (!info || info.romId !== romId || info.resumed) return;
  try {
    sessionStorage.setItem(RECOVER_KEY, JSON.stringify({ ...info, resumed: true }));
    const rec = await db.getState(romId, AUTO_SLOT);
    if (rec) await core.restoreState(rec.state);
    toast('Weiter, wo du warst');
  } catch (err) {
    console.warn('Fortsetzen nach Grafik-Absturz fehlgeschlagen', err);
  }
}

// ---------- Diagnose ----------

function isDiagOn() {
  try {
    return localStorage.getItem('rb-diag') === '1';
  } catch {
    return false;
  }
}

function setDiagOn(on) {
  try {
    localStorage.setItem('rb-diag', on ? '1' : '0');
  } catch {
    /* Speicher nicht verfügbar – nur für diese Sitzung */
  }
}

function startDiag() {
  if (!currentSession) return;
  const s = currentSession;
  s.diagEl.classList.remove('hidden');
  s.diag.timer = setInterval(() => {
    s.diagEl.textContent = `Erkannte Tastendrücke: ${s.diag.presses}`;
  }, 500);
}

function stopDiag() {
  if (!currentSession) return;
  clearInterval(currentSession.diag.timer);
  currentSession.diagEl.classList.add('hidden');
}

async function endSession() {
  if (!currentSession) return;
  const s = currentSession;
  currentSession = null;
  clearInterval(s.diag.timer);
  clearInterval(s.autosave);
  (s.cleanups || []).forEach((fn) => fn());
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  window.removeEventListener('pointerdown', s.unlock, { capture: true });
  window.removeEventListener('keydown', s.unlock, { capture: true });
  s.input.stop();
  // Beim Verlassen immer einen automatischen Speicherstand anlegen
  await autoSave(s);
  try {
    await s.core.stop();
  } catch (e) {
    console.warn(e);
  }
}

// ---------- Menü (Speichern/Laden) ----------

function sheet(html) {
  overlay.hidden = false;
  overlay.className = 'overlay';
  overlay.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  overlay.onclick = (e) => {
    if (e.target === overlay) closeSheet();
  };
  return overlay.querySelector('.sheet');
}

function closeSheet() {
  overlay.hidden = true;
  overlay.innerHTML = '';
  overlay.onclick = null;
  if (currentSession) currentSession.input.releaseAll();
}

async function openMenu(rom) {
  const states = await db.listStates(rom.id);
  const bySlot = Object.fromEntries(states.map((s) => [s.slot, s]));

  const el = sheet(`
    <h2>${esc(rom.title)}</h2>
    <p class="muted" style="margin-top:0">Spielstände auf diesem Gerät</p>
    <div class="slot">
      <div class="t">Automatisch</div>
      <div class="m">${bySlot[AUTO_SLOT] ? 'gespeichert ' + fmtDate(bySlot[AUTO_SLOT].savedAt) + ' (alle 5 Min.)' : 'noch kein Auto-Speicherstand'}</div>
      <div class="row">
        <button class="btn" data-load="${AUTO_SLOT}" ${bySlot[AUTO_SLOT] ? '' : 'disabled'}>Laden</button>
      </div>
    </div>
    <h3 class="set-title">Einstellungen</h3>
    <div class="setting">
      <label>Gameboy-Hülle <span class="val">${hull.isOn() ? 'an' : 'aus'}</span></label>
      <button class="btn" id="m-hull">Hüllen-Modus</button>
    </div>
    <div class="setting">
      <label for="s-vol">Lautstärke <span class="val" id="v-vol">${getSettings().volume}%</span></label>
      <input type="range" id="s-vol" min="0" max="200" step="5" value="${getSettings().volume}">
    </div>
    <div class="setting">
      <label><input type="checkbox" id="s-swap" ${getSettings().swap ? 'checked' : ''}> Kreuz rechts, A/B links</label>
    </div>
    <div class="setting">
      <label for="s-size">Tastengröße</label>
      <select id="s-size">
        <option value="s" ${getSettings().size === 's' ? 'selected' : ''}>klein</option>
        <option value="m" ${getSettings().size === 'm' ? 'selected' : ''}>mittel</option>
        <option value="l" ${getSettings().size === 'l' ? 'selected' : ''}>groß</option>
      </select>
    </div>
    <div class="setting">
      <label for="s-vs">Querformat: Steuerung tiefer <span class="val" id="v-vs">${getSettings().vshift} vh</span></label>
      <input type="range" id="s-vs" min="0" max="40" step="2" value="${getSettings().vshift}">
    </div>
    <div class="setting">
      <label><input type="checkbox" id="s-auto" ${getSettings().autohide ? 'checked' : ''}> Bei Tastatur oder Controller ausblenden</label>
    </div>
    <div class="setting">
      <label><input type="checkbox" id="s-frame" ${getSettings().frame ? 'checked' : ''}> Spielrahmen anzeigen (falls das Spiel einen hat)</label>
    </div>
    <div class="row">
      ${SLOTS.map((n) => {
        const s = bySlot[n];
        return `
        <div class="slot">
          <div class="t">Slot ${n}</div>
          <div class="m">${s ? 'gespeichert ' + fmtDate(s.savedAt) : 'leer'}</div>
          <div class="row">
            <button class="btn primary" data-save="${n}">Speichern</button>
            <button class="btn" data-load="${n}" ${s ? '' : 'disabled'}>Laden</button>
          </div>
        </div>`;
      }).join('')}
    </div>
    <h3 class="set-title">Sicherung</h3>
    <p class="muted" style="margin-top:0">Spielstände als Datei auf dem Gerät sichern oder wieder einspielen.</p>
    <div class="row">
      <button class="btn" id="m-export">Sicherung speichern</button>
      <button class="btn" id="m-import">Sicherung laden</button>
      <input type="file" id="m-file" accept=".json,application/json" hidden>
    </div>
    <div class="row">
      <button class="btn" id="m-diag">Diagnose ${isDiagOn() ? 'ausblenden' : 'einblenden'}</button>
      <button class="btn" id="m-reset">Neustart</button>
      <button class="btn" id="m-switch">Spiel wechseln</button>
      <button class="btn" id="m-library">Zur Bibliothek</button>
      <button class="btn ghost" id="m-close">Schließen</button>
    </div>
  `);

  el.querySelectorAll('[data-save]').forEach((b) => (b.onclick = () => saveSlot(rom, Number(b.dataset.save))));
  el.querySelectorAll('[data-load]').forEach((b) => (b.onclick = () => loadSlot(rom, Number(b.dataset.load))));
  el.querySelector('#m-reset').onclick = async () => {
    closeSheet();
    await currentSession?.core.load(new Uint8Array(rom.bytes), rom.id);
    toast('Neustart');
  };
  el.querySelector('#m-diag').onclick = () => {
    const on = !isDiagOn();
    setDiagOn(on);
    if (on) startDiag();
    else stopDiag();
    closeSheet();
  };
  // Einstellungen wirken sofort auf die laufende Spielansicht
  const gameNode = () => document.getElementById('game');
  el.querySelector('#s-vol').oninput = (e) => {
    const v = Number(e.target.value);
    el.querySelector('#v-vol').textContent = v + '%';
    saveSettings({ volume: v });
    currentSession?.core.setVolume?.(v / 100);
  };
  el.querySelector('#s-swap').onchange = (e) => {
    saveSettings({ swap: e.target.checked });
    applyLayout(gameNode());
  };
  el.querySelector('#s-size').onchange = (e) => {
    saveSettings({ size: e.target.value });
    applyLayout(gameNode());
  };
  el.querySelector('#s-vs').oninput = (e) => {
    const v = Number(e.target.value);
    el.querySelector('#v-vs').textContent = v + ' vh';
    saveSettings({ vshift: v });
    applyLayout(gameNode());
  };
  el.querySelector('#s-auto').onchange = (e) => {
    saveSettings({ autohide: e.target.checked });
  };
  el.querySelector('#s-frame').onchange = (e) => {
    saveSettings({ frame: e.target.checked });
    applyLayout(gameNode());
  };
  el.querySelector('#m-hull').onclick = openHull;
  el.querySelector('#m-export').onclick = () => exportStates(rom);
  el.querySelector('#m-import').onclick = () => el.querySelector('#m-file').click();
  el.querySelector('#m-file').onchange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) importStates(rom, file);
  };
  el.querySelector('#m-switch').onclick = () => openSwitcher(rom);
  el.querySelector('#m-library').onclick = () => {
    closeSheet();
    go('#/' + rom.console);
  };
  el.querySelector('#m-close').onclick = closeSheet;
}

// ---------- Hüllen-Modus ----------

function openHull() {
  const ready = hull.isCalibrated();
  const el = sheet(`
    <h2>Hüllen-Modus</h2>
    <p class="muted" style="margin-top:0">Für die Gameboy-Hülle mit echten Tasten: Du drückst einmal jede Taste,
    danach weiß RetroBase, wo sie auf deinem Handy liegt. Das Spielbild rückt über die Blende.</p>
    ${ready ? `<div class="setting"><label><input type="checkbox" id="h-on" ${hull.isOn() ? 'checked' : ''}> Hüllen-Modus an</label></div>` : ''}
    <div class="row" style="margin-top:12px">
      <button class="btn ${ready ? '' : 'primary'}" id="h-setup">${ready ? 'Tasten neu einlernen' : 'Tasten einlernen'}</button>
      <button class="btn ghost" id="h-close">Schließen</button>
    </div>
  `);
  overlay.classList.add('top'); // unten würde die Blende das Fenster verdecken
  const toggle = el.querySelector('#h-on');
  if (toggle) toggle.onchange = () => {
    hull.setOn(toggle.checked);
    if (toggle.checked) hull.lockPortrait();
    else hull.unlockOrientation();
  };
  el.querySelector('#h-setup').onclick = startHullSetup;
  el.querySelector('#h-close').onclick = closeSheet;
}

function startHullSetup() {
  if (!matchMedia('(orientation: portrait)').matches) return toast('Bitte das Handy hochkant halten');
  const session = currentSession;
  session?.core.pause?.().catch?.(() => {});
  overlay.className = 'hull-setup';
  overlay.onclick = null;
  // Eigenes Element, damit beim Schließen von außen keine Listener am Overlay hängen bleiben
  const root = document.createElement('div');
  overlay.replaceChildren(root);
  hull.runSetup(root, (saved) => {
    overlay.className = 'overlay';
    closeSheet();
    if (session && session === currentSession) session.core.play?.().catch?.(() => {});
    if (!saved) return;
    if (currentSession) hull.lockPortrait();
    toast('Hüllen-Modus ist an');
  });
}

// Automatischer Speicherstand: läuft im Hintergrund, stört das Spiel nicht.
// Wird vom Timer ohne Argument und beim Beenden mit der Sitzung aufgerufen
async function autoSave(session = currentSession) {
  const s = session;
  if (!s) return;
  try {
    const state = await s.core.createState();
    await db.putState(s.romId, AUTO_SLOT, state);
    s.autosaveAt = Date.now();
  } catch (err) {
    console.warn('Auto-Speicherstand fehlgeschlagen', err);
  }
}

async function saveSlot(rom, slot) {
  if (!currentSession) return;
  try {
    const state = await currentSession.core.createState();
    await db.putState(rom.id, slot, state);
    await currentSession.core.play();
    closeSheet();
    toast(`Gespeichert in Slot ${slot}`);
  } catch (err) {
    console.error(err);
    toast('Speichern fehlgeschlagen');
  }
}

async function loadSlot(rom, slot) {
  if (!currentSession) return;
  const rec = await db.getState(rom.id, slot);
  if (!rec) return toast('Slot ist leer');
  try {
    await currentSession.core.restoreState(rec.state);
    closeSheet();
    toast(`Slot ${slot} geladen`);
  } catch (err) {
    console.error(err);
    toast('Laden fehlgeschlagen');
  }
}

// ---------- Sicherung als Datei ----------

const BACKUP_FORMAT = 'retrobase-states';
const BACKUP_VERSION = 1;

function toBase64(bytes) {
  let bin = '';
  const CHUNK = 0x8000; // String.fromCharCode in Blöcken, sonst Stack-Überlauf bei großen Dateien
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function fromBase64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Alle Spielstände dieses Spiels (Auto + Slots 1–3) in eine JSON-Datei schreiben.
async function exportStates(rom) {
  try {
    const states = await db.listStates(rom.id);
    if (!states.length) return toast('Keine Spielstände zum Sichern');
    const payload = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      romId: rom.id,
      title: rom.title,
      exportedAt: Date.now(),
      states: states.map((s) => ({ slot: s.slot, savedAt: s.savedAt, data: toBase64(s.state) })),
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const safeTitle = rom.title.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || 'spiel';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeTitle}.retrobase-states.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('Sicherung gespeichert');
  } catch (err) {
    console.error(err);
    toast('Sicherung fehlgeschlagen');
  }
}

// Eine zuvor exportierte Datei wieder in die Spielstände einspielen.
async function importStates(rom, file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return toast('Datei konnte nicht gelesen werden');
  }
  if (data?.format !== BACKUP_FORMAT || !Array.isArray(data.states)) {
    return toast('Keine RetroBase-Sicherung');
  }
  if (data.romId !== rom.id) {
    return toast('Diese Sicherung gehört zu einem anderen Spiel');
  }
  const valid = [AUTO_SLOT, ...SLOTS];
  let count = 0;
  try {
    for (const s of data.states) {
      const slot = Number(s.slot);
      if (!valid.includes(slot) || typeof s.data !== 'string') continue;
      const savedAt = Number(s.savedAt) || Date.now();
      await db.putState(rom.id, slot, fromBase64(s.data), savedAt);
      count++;
    }
  } catch (err) {
    console.error(err);
    return toast('Sicherung konnte nicht eingespielt werden');
  }
  closeSheet();
  toast(count ? `${count} Stände wiederhergestellt` : 'Keine gültigen Spielstände in der Datei');
}

// ---------- Schnellwechsel ----------

async function openSwitcher(current) {
  const roms = await db.listRoms(current.console);
  const el = sheet(`
    <h2>Spiel wechseln</h2>
    <input class="search" id="sw-search" type="search" placeholder="Suchen …">
    <ul class="rom-list" id="sw-list"></ul>
  `);

  const list = el.querySelector('#sw-list');
  const draw = (filter = '') => {
    const f = filter.trim().toLowerCase();
    const shown = roms.filter((r) => !f || r.title.toLowerCase().includes(f));
    list.innerHTML = shown
      .map(
        (r) => `
        <li class="rom-item" data-id="${r.id}" style="cursor:pointer;${r.id === current.id ? 'outline:2px solid var(--accent)' : ''}">
          <div class="info">
            <div class="title">${esc(r.title)}</div>
            <div class="meta">${r.id === current.id ? 'läuft gerade' : 'zuletzt: ' + fmtDate(r.lastPlayed)}</div>
          </div>
        </li>`
      )
      .join('') || `<li class="empty">Keine Treffer.</li>`;
    list.querySelectorAll('[data-id]').forEach((li) => {
      li.onclick = () => {
        if (li.dataset.id === current.id) return closeSheet();
        closeSheet();
        go(`#/play/${li.dataset.id}`);
      };
    });
  };
  el.querySelector('#sw-search').oninput = (e) => draw(e.target.value);
  draw();
}

// ---------- Start ----------

// Beim Verlassen der App (Home-Taste, Tab-Wechsel) das laufende Spiel anhalten und Ton abschalten.
// Beim Zurückkehren läuft es weiter, sofern es vorher lief.
let resumeOnShow = false;
document.addEventListener('visibilitychange', () => {
  const s = currentSession;
  if (!s) return;
  if (document.hidden) {
    if (!resumeOnShow) {
      resumeOnShow = true;
      s.core.pause?.().catch?.(() => {});
    }
  } else if (resumeOnShow) {
    resumeOnShow = false;
    s.core.play?.().catch?.(() => {});
  }
});

hull.initHull();
render();
initCartWatch();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service Worker', err));
  // Der Emulator braucht cross-origin isolation. GitHub Pages setzt die Header nicht, der Service Worker
  // liefert sie aus. Sobald er die Seite übernimmt, muss sie einmal neu geladen werden (höchstens einmal pro Tab).
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (self.crossOriginIsolated) return;
    try {
      if (sessionStorage.getItem('rb-coi-reload')) return;
      sessionStorage.setItem('rb-coi-reload', '1');
    } catch {
      /* ohne Speicher lieber nicht in eine Schleife laufen */
      return;
    }
    location.reload();
  });
}
