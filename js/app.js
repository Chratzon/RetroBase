// MoReDock – Haupt-App: Startseite mit Spielen, Spielansicht, Spielmenü, Einstellungen.
// Routing über den URL-Hash, damit der Zurück-Button (Android/Browser) funktioniert.

import * as db from './db.js';
import { createInput, KEYBOARD_HELP } from './input.js';
import { handheldCore } from './cores/handheld.js';
import * as hull from './hull.js';
import { icon } from './icons.js';
import { WORDMARK } from './logo.js';
import { CartReader, appVersion, isSupported as cartReaderSupported, onReaderPlugged } from './cartreader.js';
import * as cartsave from './cartsave.js';
import { pixelOut } from './pixelout.js';
import { ensureIsolated, setupPending } from './isolation.js';

const APP_VERSION = '0.10.0';
let isolationReady = Promise.resolve(); // siehe Start am Ende der Datei

const CONSOLES = {
  hh: { core: handheldCore, label: 'Handheld', color: '#d4f25a', extensions: '.gb,.gbc' },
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
  const d = new Date(ts);
  const time = d.toLocaleTimeString('de-DE', { timeStyle: 'short' });
  const midnight = new Date().setHours(0, 0, 0, 0);
  if (ts >= midnight) return `heute, ${time}`;
  if (ts >= new Date(midnight).setDate(new Date(midnight).getDate() - 1)) return `gestern, ${time}`;
  return `${d.toLocaleDateString('de-DE', { dateStyle: 'medium' })}, ${time}`;
}

function fmtSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function setView(html) {
  app.innerHTML = html;
}

// Von der Startseite aus gestartet? Dann führt „Beenden“ im Verlauf zurück, statt einen neuen Eintrag anzulegen.
let homeBelow = false;

function go(hash, { replace = false } = {}) {
  if (location.hash === hash) return render();
  if (hash.startsWith('#/play/') && !currentSession) homeBelow = true;
  // Von Spiel zu Spiel ersetzen: „Zurück“ führt immer zur Startseite, nie ins vorherige Spiel
  if (replace || (hash.startsWith('#/play/') && currentSession)) location.replace(hash);
  else location.hash = hash;
}

function exitGame(consoleId) {
  if (homeBelow) history.back();
  else go(`#/${consoleId}`, { replace: true });
}

// ---------- Router ----------

const SETTINGS_DEFAULT = { volume: 100, swap: false, size: 'm', vshift: 0, autohide: true, frame: false, cartStart: 'menu' };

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

let homeConsole = 'hh'; // zuletzt gewählte Konsole auf der Startseite

async function render() {
  const hash = location.hash || '#/';
  const parts = hash.replace(/^#\/?/, '').split('/');

  // Ein offenes Fenster gehört zur alten Ansicht
  if (sheetState) closeSheet({ resume: false });
  else if (overlay.className === 'boot') clearOverlay();

  if (currentSession && !(parts[0] === 'play' && parts[1] === currentSession.romId)) {
    await endSession();
  }

  if (parts[0] === 'play' && parts[1]) {
    return renderGame(parts[1]);
  }
  homeBelow = false;
  return renderLibrary(CONSOLES[parts[0]] ? parts[0] : homeConsole);
}

window.addEventListener('hashchange', render);

// ---------- Startanimation ----------

const CONSOLE_ART = {
  hh: `
    <svg class="console-art" viewBox="0 0 210 112" aria-hidden="true">
      <path d="M38 6h134a36 36 0 0136 36v28a36 36 0 01-36 36c-12 0-18-8-30-8H68c-12 0-18 8-30 8A36 36 0 012 70V42A36 36 0 0138 6z" fill="#3d3550"/>
      <path d="M38 2h134a36 36 0 0136 36v28a36 36 0 01-36 36c-12 0-18-8-30-8H68c-12 0-18 8-30 8A36 36 0 012 66V38A36 36 0 0138 2z" fill="#5d5376"/>
      <rect x="58" y="12" width="94" height="72" rx="9" fill="#17131f"/>
      <rect x="65" y="19" width="80" height="58" rx="3" fill="#2c3315"/>
      <rect class="lcd" x="65" y="19" width="80" height="58" rx="3"/>
      <circle class="led" cx="181" cy="25" r="2.6"/>
      <circle cx="31" cy="50" r="17" fill="#3d3550"/>
      <path d="M31 37l5 7h-10zM31 63l5-7h-10zM18 50l7-5v10zM44 50l-7-5v10z" fill="#fbf7f2"/>
      <circle cx="170" cy="58" r="8" fill="#ff3d7f"/><circle cx="190" cy="45" r="8" fill="#ff3d7f"/>
      <g fill="#8e85a6"><rect x="24" y="80" width="14" height="5" rx="2.5"/><rect x="172" y="80" width="14" height="5" rx="2.5"/></g>
    </svg>`,
};

const BOOT_MS = 1700;

function bootMarkup(consoleId, title) {
  return `<div class="device">${CONSOLE_ART[consoleId]}<div class="name">${esc(title)}</div></div>`;
}

// Kurze Konsolen-Animation beim Start eines Spiels, Tippen überspringt sie.
// Liefert ein Promise, das am Ende der Animation erfüllt ist; hide() blendet sie aus.
function playBoot(consoleId, title) {
  const c = CONSOLES[consoleId];
  overlay.hidden = false;
  overlay.className = 'boot';
  overlay.style.setProperty('--boot-color', c.color);
  overlay.innerHTML = bootMarkup(consoleId, title);
  const node = overlay.firstElementChild;
  const ended = new Promise((resolve) => {
    overlay.onclick = resolve;
    setTimeout(resolve, matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : BOOT_MS);
  });
  const hide = () => {
    if (overlay.firstElementChild === node) clearOverlay(); // inzwischen zeigt das Overlay etwas anderes
  };
  return { ended, hide };
}

function clearOverlay() {
  overlay.hidden = true;
  overlay.className = 'overlay';
  overlay.innerHTML = '';
  overlay.onclick = null;
}

// ---------- Startseite ----------

const SEARCH_FROM = 8; // Suchfeld erst zeigen, wenn die Liste unübersichtlich wird
const SHELLS = ['#ff3d7f', '#d4f25a', '#8e85a6', '#ffb454', '#5cc4d6', '#b48cf2'];

const shotUrl = (bytes) => 'data:image/png;base64,' + toBase64(bytes);

// Bild des letzten Spielstands. Spiele mit eigenem Rahmen liefern 256×224, dort wird der Rahmen weggeschnitten.
function shotMarkup(bytes) {
  // Breite steht im PNG-Kopf (Byte 16–19)
  const width = (bytes[18] << 8) | bytes[19];
  return `<img class="shot${width === 256 ? ' framed' : ''}" src="${shotUrl(bytes)}" alt="" draggable="false">`;
}

// Jedes Spiel erscheint als Modul: Farbe aus der Spiel-ID, auf dem Etikett das letzte Bild oder der Titel
function cartArt(rom, shot) {
  const shell = SHELLS[parseInt(rom.id.slice(0, 6), 16) % SHELLS.length];
  return `
    <span class="module" style="--shell:${shell}">
      <span class="module-label">${shot ? shotMarkup(shot) : `<span class="module-title">${esc(rom.title)}</span>`}</span>
    </span>`;
}

function launch(rom) {
  bootNext = rom.id;
  go(`#/play/${rom.id}`);
}
let bootNext = null; // dieses Spiel bekommt beim Öffnen die Startanimation

let homeDraw = 0;

async function renderLibrary(consoleId) {
  const draw = ++homeDraw;
  homeConsole = consoleId;
  document.body.classList.remove('in-game');
  const c = CONSOLES[consoleId];
  const roms = await db.listRoms(consoleId);
  const shots = Object.fromEntries(
    await Promise.all(roms.map(async (r) => [r.id, (await db.getState(r.id, AUTO_SLOT))?.shot]))
  );
  if (draw !== homeDraw || currentSession || location.hash.startsWith('#/play/')) return; // inzwischen woanders

  const last = roms[0]?.lastPlayed ? roms[0] : null; // Liste ist nach „zuletzt gespielt“ sortiert

  setView(`
    <header class="home-head">
      <h1 class="wordmark">${WORDMARK}</h1>
      <button class="icon-btn" id="settings" aria-label="Einstellungen" title="Einstellungen">${icon('settings')}</button>
    </header>
    ${Object.keys(CONSOLES).length > 1 ? `
    <nav class="tabs" aria-label="Konsole">
      ${Object.entries(CONSOLES)
        .map(([id, k]) => `<button data-console="${id}" ${id === consoleId ? 'aria-current="page"' : ''}>${esc(k.label)}</button>`)
        .join('')}
    </nav>` : ''}
    <input type="file" id="file" accept="${c.extensions}" multiple hidden>

    ${last ? `
      <button class="hero" data-play="${last.id}">
        ${cartArt(last, shots[last.id])}
        <span class="hero-text">
          <span class="hero-kicker">Zuletzt gespielt</span>
          <span class="hero-title">${esc(last.title)}</span>
          <span class="hero-meta">${fmtDate(last.lastPlayed)}</span>
          <span class="btn primary">${icon('play')} Spielen</span>
        </span>
      </button>` : ''}

    ${roms.length ? `
      <div class="section-head">
        <h2>Deine Spiele</h2>
        <button class="btn" id="add">${icon('plus')} Hinzufügen</button>
      </div>
      ${roms.length >= SEARCH_FROM ? '<input class="search" id="search" type="search" placeholder="Spiel suchen" aria-label="Spiel suchen">' : ''}
      <ul class="games" id="list"></ul>` : ''}

    ${roms.length ? '' : `
      <div class="empty">
        ${CONSOLE_ART[consoleId]}
        <h2>Noch keine Spiele</h2>
        <p>Lies ein eigenes Modul ein oder wähle eine Spieldatei von deinem Handy.</p>
        ${consoleId === 'hh' ? `<button class="btn primary" id="empty-cart">${icon('cart')} Modul einlesen</button>` : ''}
        <button class="btn" id="empty-file">${icon('file')} Datei auswählen</button>
      </div>`}
  `);

  const on = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.onclick = fn;
  };
  const fileInput = document.getElementById('file');
  fileInput.onchange = () => importFiles(consoleId, fileInput.files);
  on('settings', () => openSettings());
  on('add', () => openAdd(consoleId));
  on('empty-cart', () => openCartReader(consoleId));
  on('empty-file', () => fileInput.click());
  app.querySelectorAll('[data-console]').forEach((b) => {
    b.onclick = () => go(`#/${b.dataset.console}`, { replace: true });
  });
  const hero = app.querySelector('.hero');
  if (hero) hero.onclick = () => launch(last);

  const list = document.getElementById('list');
  if (!list) return;
  const drawList = (filter = '') => {
    const f = filter.trim().toLowerCase();
    const shown = roms.filter((r) => !f || r.title.toLowerCase().includes(f) || r.fileName.toLowerCase().includes(f));
    list.innerHTML = shown
      .map(
        (r) => `
        <li class="game-tile">
          <button class="tile-play" data-play="${r.id}" aria-label="${esc(r.title)} spielen">
            ${cartArt(r, shots[r.id])}
          </button>
          <span class="tile-foot">
            <span class="tile-title">${esc(r.title)}</span>
            <button class="icon-btn small" data-more="${r.id}" aria-label="Mehr zu ${esc(r.title)}">${icon('more')}</button>
          </span>
        </li>`
      )
      .join('') || '<li class="no-hits">Kein Spiel gefunden.</li>';
    const byId = (id) => roms.find((r) => r.id === id);
    list.querySelectorAll('[data-play]').forEach((b) => (b.onclick = () => launch(byId(b.dataset.play))));
    list.querySelectorAll('[data-more]').forEach((b) => (b.onclick = () => openGameInfo(byId(b.dataset.more), shots[b.dataset.more])));
  };
  const search = document.getElementById('search');
  if (search) search.oninput = () => drawList(search.value);
  drawList();
}

function openAdd(consoleId) {
  const el = sheet({
    title: 'Spiel hinzufügen',
    body: `<div class="rows">
      ${consoleId === 'hh' ? row({ id: 'add-cart', icon: 'cart', label: 'Modul einlesen', sub: 'Vom Modul-Leser per USB, mit Spielstand' }) : ''}
      ${row({ id: 'add-file', icon: 'file', label: 'Datei auswählen', sub: `${CONSOLES[consoleId].extensions.split(',').join(' oder ')}, auch mehrere auf einmal` })}
    </div>`,
  });
  const cartBtn = el.querySelector('#add-cart');
  if (cartBtn) cartBtn.onclick = () => openCartReader(consoleId);
  el.querySelector('#add-file').onclick = () => {
    closeSheet();
    document.getElementById('file').click();
  };
}

function openGameInfo(rom, shot) {
  const el = sheet({
    title: rom.title,
    body: `
      <div class="game-info">
        ${cartArt(rom, shot)}
        <dl>
          <dt>Zuletzt gespielt</dt><dd>${rom.lastPlayed ? fmtDate(rom.lastPlayed) : 'noch nie'}</dd>
          <dt>Datei</dt><dd>${esc(rom.fileName)}, ${fmtSize(rom.size)}</dd>
        </dl>
      </div>
      <button class="btn primary wide" id="gi-play">${icon('play')} Spielen</button>
      <div class="rows">
        ${backupRows()}
        ${row({ id: 'gi-remove', icon: 'trash', label: 'Vom Gerät entfernen', danger: true })}
      </div>`,
  });
  el.querySelector('#gi-play').onclick = () => {
    closeSheet();
    launch(rom);
  };
  bindBackupRows(el, rom);
  el.querySelector('#gi-remove').onclick = () => removeRom(rom.console, rom.id);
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
  const ok = await ask({
    title: `„${rom.title}“ entfernen?`,
    text: 'Auch alle Spielstände dieses Spiels werden von diesem Gerät gelöscht, ebenso die gesicherten Stände von deinem Modul.',
    ok: 'Entfernen',
    danger: true,
  });
  if (!ok) return;
  await db.deleteRom(id);
  closeSheet();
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

async function openCartReader(consoleId) {
  let busy = false;
  const el = sheet({
    title: 'Modul einlesen',
    body: '<div id="cr-body"></div>',
    canClose: () => {
      if (busy) toast('Bitte warten, bis der Vorgang fertig ist');
      return !busy;
    },
    onDismiss: () => renderLibrary(consoleId),
  });
  const body = el.querySelector('#cr-body');
  const isOpen = () => document.body.contains(body);
  const onGone = () => {
    if (!isOpen()) return cartListeners.delete(onGone);
    if (!busy) showConnect();
  };
  cartListeners.add(onGone);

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
      body.innerHTML = `<div class="notice">Dieser Browser kann nicht auf USB-Geräte zugreifen. Bitte MoReDock in Chrome öffnen (Android oder Computer).</div>`;
      return;
    }
    body.innerHTML = `
      <p>Steck den Modul-Leser (Pico mit Spielmodul) per USB an und tippe auf <b>Verbinden</b>.
      Der Browser fragt dann, ob MoReDock auf das Gerät zugreifen darf.</p>
      <button class="btn primary wide" id="cr-connect">Verbinden</button>`;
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
    body.innerHTML = '<p class="muted">Modul wird erkannt …</p>';
    await cartIdle(); // wird gerade noch ein Spielstand aufs Modul geschrieben?
    if (!isOpen()) return;
    if (!cartReader) return showConnect();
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
          log.textContent = res.lines.join('\n').replace(/Nintendo-Logo/g, 'Modul-Kennung'); // Wortlaut der Firmware bis 1.2.0
        });
      return;
    }

    cartWatch.lastKey = cartKey(info); // dieses Modul nicht danach noch automatisch starten
    const local = await findRomForCart(consoleId, info);
    const hasSave = info.ram > 0;
    const backups = local && hasSave ? (await db.listSaveBackups(local.id)).filter((b) => cartsave.cartPart(b.data, info)) : [];
    body.innerHTML = `
      <div class="cart-found">
        <b>${esc(info.title || 'Unbekanntes Spiel')}</b>
        <span>${local ? 'Schon in deiner Sammlung' : 'Noch nicht in deiner Sammlung'}</span>
        <span>Spiel ${fmtSize(info.rom)}, ${hasSave ? `Spielstand ${fmtSize(info.ram)}${info.battery ? ' mit Batterie' : ''}` : 'kein Spielstand-Speicher'} (${esc(info.mapper)})</span>
      </div>
      ${local ? `<button class="btn primary wide" id="cr-play">${icon('play')} Spielen</button>` : `<button class="btn primary wide" id="cr-dump">${icon('backup')} Spiel einlesen</button>`}
      ${local ? `<div class="rows">
        ${hasSave ? row({ id: 'cr-pull', icon: 'backup', label: 'Spielstand vom Modul holen' }) : ''}
        ${hasSave ? row({ id: 'cr-push', icon: 'restore', label: 'Spielstand aufs Modul schreiben' }) : ''}
        ${backups.length ? row({ id: 'cr-old', icon: 'restart', label: 'Gesicherte Stände', sub: 'Einen früheren Stand zurück aufs Modul schreiben' }) : ''}
        ${row({ id: 'cr-dump', icon: 'cart', label: 'Spiel neu einlesen' })}
      </div>` : ''}
      <p class="hint">${cartSaveOn() ? 'Beim Spielen wird der Spielstand aufs Modul gesichert, abschaltbar in den Einstellungen. Der Stand davor bleibt auf dem Handy gesichert.' : 'Der Spielstand auf dem Modul bleibt unverändert, bis du ihn ausdrücklich überschreibst.'} Firmware ${esc(cartReader.firmware)}.</p>`;

    const playBtn = body.querySelector('#cr-play');
    if (playBtn) playBtn.onclick = () => {
      closeSheet();
      playFromCart(local.id, cartWatch.lastKey);
    };
    body.querySelector('#cr-dump').onclick = () => task(() => dumpGame(info));
    const pull = body.querySelector('#cr-pull');
    if (pull) pull.onclick = () => task(() => pullSave(local, info).then((msg) => done(local, msg)));
    const push = body.querySelector('#cr-push');
    if (push) push.onclick = () => task(() => pushSave(local, info));
    const oldBtn = body.querySelector('#cr-old');
    if (oldBtn) oldBtn.onclick = () => showBackups(local, info, backups);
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
    let msg = `„${rom.title}“ ist jetzt in deiner Sammlung.`;
    if (info.ram > 0) msg += ' ' + (await pullSave(rom, info));
    done(rom, msg);
  }

  // Spielstand vom Modul aufs Handy. Fragt nach, bevor ein anderer Spielstand ersetzt wird.
  async function pullSave(rom, info) {
    const { bytes } = await cartReader.readRam(progress('Spielstand wird gelesen …'));
    const current = await db.getSave(rom.id);
    if (current && cartsave.sameBytes(cartsave.cartPart(current, info) || current, bytes)) return 'Der Spielstand ist schon auf dem neuesten Stand.';
    const replace = !current || await ask({
      title: 'Spielstand auf dem Handy ersetzen?',
      text: 'Auf diesem Handy gibt es schon einen anderen Spielstand für dieses Spiel. Er wird durch den vom Modul ersetzt und vorher gesichert.',
      ok: 'Ersetzen',
      cancel: 'Behalten',
      danger: true,
    });
    if (!replace) {
      return 'Der Spielstand auf dem Handy wurde behalten.';
    }
    await cartsave.useCart(db, rom.id, info, bytes);
    return 'Der Spielstand vom Modul wurde übernommen.';
  }

  async function pushSave(rom, info) {
    const save = await db.getSave(rom.id);
    if (!save) throw new Error('Auf diesem Handy gibt es noch keinen Spielstand für dieses Spiel.');
    const data = cartsave.cartPart(save, info);
    if (!data) throw new Error('Der Spielstand auf dem Handy passt nicht zu diesem Modul.');
    const ok = await ask({
      title: 'Spielstand auf dem Modul überschreiben?',
      text: 'Der bisherige Stand des Moduls wird vorher auf dem Handy gesichert.',
      ok: 'Überschreiben',
      danger: true,
    });
    if (!ok) return;
    await overwriteCart(rom, info, data);
    done(rom, 'Der Spielstand ist jetzt auf dem Modul.');
  }

  // Erst sichern, dann schreiben und prüfen
  async function overwriteCart(rom, info, data) {
    progress('Spielstand vom Modul wird gesichert …');
    const { cart } = await cartsave.compare(cartReader, db, rom.id, info);
    await cartsave.allowOverwrite(db, rom.id, cart);
    await cartsave.writeCart(cartReader, db, rom.id, info, data, {
      onProgress: progress('Spielstand wird aufs Modul geschrieben …'),
      backup: true,
    });
  }

  function showBackups(rom, info, backups) {
    body.innerHTML = `
      <p>Gesichert, bevor MoReDock sie ersetzt hat. Tippe auf einen Stand, um ihn aufs Modul zurückzuschreiben.</p>
      <div class="rows">
        ${backups.map((b, i) => row({ id: `cr-b${i}`, icon: 'restore', label: b.savedAt ? fmtDate(b.savedAt) : 'Ältere Sicherung', sub: b.origin === 'phone' ? 'Stand vom Handy' : 'Stand vom Modul' })).join('')}
      </div>
      <button class="btn wide" id="cr-back">Zurück zum Modul</button>`;
    body.querySelector('#cr-back').onclick = showCart;
    backups.forEach((b, i) => {
      body.querySelector(`#cr-b${i}`).onclick = () =>
        task(async () => {
          const ok = await ask({
            title: 'Diesen Stand zurückholen?',
            text: 'Er gilt danach auf dem Modul und auf dem Handy. Die jetzigen Stände werden vorher gesichert.',
            ok: 'Zurückholen',
          });
          if (!ok) return;
          const data = cartsave.cartPart(b.data, info);
          await overwriteCart(rom, info, data);
          await cartsave.useCart(db, rom.id, info, data);
          done(rom, 'Der frühere Stand ist wieder auf dem Modul und auf dem Handy.');
        });
    });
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
// erkanntes Modul startet von selbst: kurze Startanimation, dann läuft das Spiel.

const CART_POLL_MS = 2000;
const cartWatch = { pending: null, lastKey: undefined, booting: false };
const cartListeners = new Set(); // werden aufgerufen, wenn der Leser getrennt wird

const { cartKey } = cartsave;
const romKey = (rom) => `${db.readHeaderTitle(rom.bytes) || ''}|${(rom.bytes[0x14e] << 8) | rom.bytes[0x14f]}`;
const cartAutoStart = () => getPref('rb-cart-auto', true);
const cartSaveOn = () => getPref('rb-cart-save', true);
const cartPurgeOn = () => getPref('rb-cart-purge', false);

// Abläufe aus mehreren Befehlen (prüfen, lesen, schreiben) dürfen sich nicht vermischen.
let cartBusy = null;

async function cartIdle() {
  while (cartBusy) await cartBusy;
}

async function cartTask(fn) {
  await cartIdle();
  const work = (async () => fn())();
  cartBusy = work.then(() => {}, () => {}).then(() => {
    cartBusy = null;
  });
  return work;
}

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

// Läuft höchstens einmal gleichzeitig; „Modul einlesen“ wartet darauf, damit nie zwei Verbindungen entstehen.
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
    await syncCart(s);
    return;
  }
  s.cartMisses = (s.cartMisses || 0) + 1;
  if (s.cartMisses < CART_PULL_MISSES) return;
  cartWatch.lastKey = cartReader ? null : undefined; // erneutes Einstecken startet wieder
  const open = s.sync && cartSaveOn() && hasUnsynced(s);
  s.sync = null;
  s.cartKey = null;
  const later = open ? ' Beim nächsten Einstecken kommt der neueste Stand aufs Modul.' : '';
  if (!s.fromCart && !cartPurgeOn()) {
    toast(`Modul entfernt. Das Spiel läuft weiter, gespeichert wird auf dem Handy.${later}`, 3500);
    return;
  }
  closeSheet({ resume: false });
  await playPullEffect(s);
  if (currentSession !== s) return; // währenddessen schon verlassen
  exitGame(s.consoleId); // endSession sichert Auto-Speicherstand und Spielstand
  toast(`Modul entfernt. Spiel beendet, Spielstand auf dem Handy gesichert.${later}`, 3500);
}

// Spiel anhalten und das Display verpixeln. Klappt das nicht, endet das Spiel einfach ohne Effekt.
async function playPullEffect(s) {
  if (!s.loaded) return;
  document.getElementById('game')?.classList.add('closing');
  try {
    s.input.releaseAll();
    await s.core.pause();
    await pixelOut(s.core.getCanvas().parentElement, s.core.screenshot());
  } catch (err) {
    console.warn('Schlusseffekt fehlgeschlagen', err);
  }
}

function cartPoll() {
  if (!cartBusy && !cartWatch.booting) cartTask(pollOnce).catch((err) => console.warn('Modul-Leser', err));
}

async function pollOnce() {
  if (currentSession?.cartKey) return checkCartStillThere(currentSession);
  // Nicht stören, solange ein Spiel läuft, ein Fenster offen ist oder gerade gestartet wird
  const quiet = currentSession || !overlay.hidden;
  if (!cartReader) {
    if (!quiet && !cartWatch.pending) await purgeTick(null);
    return;
  }
  // Läuft schon ein Spiel (z. B. nach Neuladen der Seite), das steckende Modul nur merken, nicht starten
  if (quiet && cartWatch.lastKey !== undefined) return;
  let info;
  try {
    info = await cartReader.info();
  } catch {
    return;
  }
  const key = cartKey(info);
  if (!quiet) await purgeTick(key);
  if (key === cartWatch.lastKey) return;
  cartWatch.lastKey = key;
  if (!key || quiet) return;
  if (currentSession || !overlay.hidden) return;
  if (cartAutoStart()) cartBoot(info);
  else toast(`Modul erkannt: ${info.title}. Über „Hinzufügen“ kannst du es spielen.`);
}

// ---------- Spielstand beim Spielen aufs Modul sichern ----------
// Die Regeln dafür stehen in cartsave.js. s.sync gibt es nur, wenn der Abgleich beim Start geklappt hat.

const CART_SAVE_GAP_MS = 10 * 1000; // manche Spiele nutzen den Speicher auch zum Rechnen
const CART_SAVE_TRIES = 3;

// Vor dem Laden: Handy und Modul auf denselben Stand bringen.
// s.cartWon heißt danach: Es gilt der Stand vom Modul, ein Zwischenstand vom Handy passt nicht mehr dazu.
async function prepareCartSave(s) {
  const preferCart = s.fromCart && getSettings().cartStart === 'cart';
  if (!s.cartKey || !(cartSaveOn() || preferCart)) return;
  try {
    await cartTask(async () => {
      const info = await cartReader.info();
      if (cartKey(info) !== s.cartKey || !cartsave.canAutoSave(info)) return;
      const { kind, cart, phone } = await cartsave.compare(cartReader, db, s.romId, info);
      const takeCart = async () => {
        await cartsave.useCart(db, s.romId, info, cart);
        s.cartWon = true;
      };
      // Beim Sichern abgebrochen: Auf dem Modul liegt ein halber Stand, vollständig ist nur der vom Handy
      const unfinished = !!(await db.getCartSync(s.romId))?.pending;
      if (kind === 'cart') {
        await takeCart();
      } else if (preferCart && (kind === 'conflict' || (kind === 'phone' && !cartSaveOn() && !unfinished))) {
        await takeCart();
        toast('Es gilt der Spielstand vom Modul. Der vom Handy ist gesichert.', 3500);
      } else if (!cartSaveOn()) {
        return; // nur lesen, nichts aufs Modul schreiben
      } else if (kind === 'phone') {
        await cartsave.writeCart(cartReader, db, s.romId, info, phone);
      } else if (kind === 'conflict') {
        const choice = await choose({
          title: 'Welcher Spielstand soll gelten?',
          text: 'Auf dem Modul liegt ein anderer Spielstand als auf dem Handy. Beide werden vorher gesichert, es geht nichts verloren.',
          options: [['cart', 'Vom Modul'], ['phone', 'Vom Handy']],
        });
        if (currentSession !== s) return;
        if (choice === 'cart') await takeCart();
        else if (choice === 'phone') {
          await db.addSaveBackup(s.romId, phone, 'phone');
          await cartsave.allowOverwrite(db, s.romId, cart);
          await cartsave.writeCart(cartReader, db, s.romId, info, phone);
        } else {
          toast('Es gilt der Stand vom Handy. Das Modul bleibt unverändert.', 3500);
          return;
        }
      }
      if (!cartSaveOn()) return;
      s.sync = { info, synced: cartsave.cartPart(await db.getSave(s.romId), info), last: null, at: Date.now(), wroteAt: 0, fails: 0, backup: false };
    });
  } catch (err) {
    console.warn('Abgleich mit dem Modul fehlgeschlagen', err);
    toast(`Der Spielstand wird diesmal nur auf dem Handy gesichert. ${err.message || ''}`, 5000);
  }
}

function currentCartPart(s) {
  if (!s.loaded || !s.sync) return null; // vor dem Laden liefert der Core noch den Stand des vorherigen Spiels
  return cartsave.cartPart(s.core.getSave(), s.sync.info);
}

function hasUnsynced(s) {
  const data = currentCartPart(s);
  return !!data && !cartsave.sameBytes(data, s.sync.synced);
}

// Schreibt den Spielstand, wenn er sich geändert hat und das Spiel gerade nicht mehr daran schreibt.
// now: sofort, weil das Spiel angehalten ist oder endet; onPhone: auf dem Handy ist er schon gesichert
async function syncCart(s, { now = false, onPhone = false } = {}) {
  if (!s.sync || !cartReader || !cartSaveOn()) return;
  const { sync } = s;
  const data = currentCartPart(s);
  if (!data) return;
  const settled = sync.last && cartsave.sameBytes(sync.last, data);
  sync.last = data;
  if (cartsave.sameBytes(data, sync.synced)) return;
  if (!now && (!settled || Date.now() - sync.wroteAt < CART_SAVE_GAP_MS)) return;
  try {
    // Erst auf dem Handy festhalten, dann aufs Modul: So gibt es immer einen vollständigen Stand
    if (!onPhone) await db.putSave(s.romId, s.core.getSave());
    await cartsave.writeCart(cartReader, db, s.romId, sync.info, data, { backup: sync.backup });
    if (!sync.wroteAt) toast('Spielstand aufs Modul gesichert');
    sync.synced = data;
    sync.at = sync.wroteAt = Date.now();
    sync.backup = false;
    sync.fails = 0;
  } catch (err) {
    console.warn('Spielstand nicht aufs Modul gesichert', err);
    if (!err.foreign && ++sync.fails < CART_SAVE_TRIES) return; // beim nächsten Mal nochmal
    s.sync = null;
    toast(`Der Spielstand wird nur noch auf dem Handy gesichert. ${err.message || ''}`, 5000);
  }
}

// ---------- Eingelesene Spiele beim Abziehen löschen ----------
// Gelöscht wird nur das Spiel, nie ein Spielstand, und nur Spiele, die vom Modul stammen.

async function cartRomsWithout(key) {
  const out = [];
  for (const consoleId of Object.keys(CONSOLES)) {
    for (const meta of await db.listRoms(consoleId)) {
      if (meta.source !== 'cart') continue;
      const rom = await db.getRom(meta.id);
      if (rom && romKey(rom) !== key) out.push(meta);
    }
  }
  return out;
}

// Erst wenn zweimal hintereinander dasselbe steckt (oder nichts), damit ein Wackler nichts löscht.
// Läuft auch nach dem Öffnen der App, falls das Modul in der Zwischenzeit gezogen wurde.
async function purgeTick(key) {
  if (!cartPurgeOn() || cartWatch.purgedFor === key) return;
  if (cartWatch.purgeSeen !== key) {
    cartWatch.purgeSeen = key;
    return;
  }
  const roms = await cartRomsWithout(key);
  if (currentSession || !overlay.hidden || cartWatch.booting) return;
  for (const rom of roms) await db.deleteRomOnly(rom.id);
  cartWatch.purgedFor = key;
  if (!roms.length) return;
  toast(`${roms.length === 1 ? `„${roms[0].title}“` : `${roms.length} Spiele`} vom Handy gelöscht. Die Spielstände bleiben.`, 3500);
  if (!currentSession && !location.hash.startsWith('#/play/')) renderLibrary(homeConsole);
}

function purgeAgain() {
  cartWatch.purgedFor = cartWatch.purgeSeen = undefined;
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
    ${bootMarkup(consoleId, info.title || 'Modul')}
    <div class="cart-boot">
      <p class="muted" id="cb-status">Modul erkannt</p>
      <div class="progress" id="cb-progress" hidden><div class="bar" id="cb-bar"></div></div>
      <button class="btn ghost" id="cb-cancel">Abbrechen</button>
    </div>`;
  const status = overlay.querySelector('#cb-status');
  const finish = () => {
    cartWatch.booting = false;
    clearOverlay();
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
      status.textContent = 'Spiel wird geladen …';
      const bar = overlay.querySelector('#cb-bar');
      overlay.querySelector('#cb-progress').hidden = false;
      const onProgress = (done, total) => {
        bar.style.width = Math.floor((done / total) * 100) + '%';
      };
      const { bytes, checksumOk } = await cartReader.readRom(onProgress);
      if (cancelled) return;
      if (checksumOk === false) {
        throw new Error('Das Spiel wurde nicht sauber gelesen. Modul neu einstecken oder über „Hinzufügen“ einlesen.');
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
      // auf dem Handy ersetzt der Autostart nie, das geht nur über „Modul einlesen“.
      if (info.ram > 0 && !(await db.getSave(rom.id))) {
        status.textContent = 'Spielstand wird geladen …';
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
      setTimeout(resolve, Math.max(0, 2200 - (Date.now() - startedAt)));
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
    toast('Spiel nicht gefunden');
    return go('#/', { replace: true });
  }
  const c = CONSOLES[rom.console];
  const coarse = matchMedia('(pointer: coarse)').matches;
  document.body.classList.add('in-game');

  const boot = bootNext === romId ? playBoot(rom.console, rom.title) : null;
  bootNext = null;
  if (!boot) clearOverlay();
  setView(`
    <div class="game${coarse ? '' : ' controls-hidden'}" id="game">
      <div class="game-bar">
        <button class="icon-btn" id="exit" aria-label="Spiel beenden" title="Spiel beenden">${icon('back')}</button>
        <div class="title">${esc(rom.title)}</div>
        <button class="icon-btn" id="hull-off" title="Hüllen-Modus ausschalten" aria-label="Hüllen-Modus ausschalten">${icon('pad')}</button>
        <button class="icon-btn" id="mute" aria-label="Ton aus" aria-pressed="false"></button>
        <button class="icon-btn" id="fs"></button>
        <button class="icon-btn" id="menu" title="Menü" aria-label="Menü">${icon('menu')}</button>
      </div>
      <div class="play" id="controls">
        <div class="screen-wrap" id="screen">
          <div class="game-canvas-holder"><canvas id="game-canvas" width="${c.core.width}" height="${c.core.height}"></canvas></div>
          <div class="diag hidden" id="diag"></div>
        </div>
        <div class="dpad-wrap ctl">
          <div class="dpad">
            <button class="pad-btn up" data-btn="up" aria-label="Oben"></button>
            <button class="pad-btn left" data-btn="left" aria-label="Links"></button>
            <div class="center"></div>
            <button class="pad-btn right" data-btn="right" aria-label="Rechts"></button>
            <button class="pad-btn down" data-btn="down" aria-label="Unten"></button>
          </div>
        </div>
        <div class="pills ctl">
          <button class="pad-btn pill" data-btn="select">Select</button>
          <button class="pad-btn pill" data-btn="start">Start</button>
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

  document.getElementById('exit').onclick = () => exitGame(rom.console);
  document.getElementById('menu').onclick = () => openMenu(rom);
  // Handy ist nicht (mehr) in der Hülle: zurück zu den Touch-Tasten. Der Knopf erscheint nur im Hüllen-Modus.
  document.getElementById('hull-off').onclick = () => {
    hull.setOn(false);
    setControls(true);
    toast('Hüllen-Modus aus. Einschalten im Menü unter Einstellungen.');
  };

  const cleanups = [];

  // Vollbild: blendet die obere Leiste aus. Wo der Browser es erlaubt, wird zusätzlich echtes Vollbild genutzt.
  // Auf dem iPhone fehlt die Vollbild-Schnittstelle, dort wirkt nur der Leisten-Modus.
  const fsBtn = document.getElementById('fs');
  const syncFs = () => {
    const on = gameEl.classList.contains('immersive');
    fsBtn.innerHTML = icon(on ? 'shrink' : 'fullscreen');
    fsBtn.title = on ? 'Vollbild beenden' : 'Vollbild';
    fsBtn.setAttribute('aria-label', fsBtn.title);
  };
  const setImmersive = async (on) => {
    gameEl.classList.toggle('immersive', on);
    try {
      if (on && document.fullscreenEnabled && !document.fullscreenElement) await document.documentElement.requestFullscreen();
      if (!on && document.fullscreenElement) await document.exitFullscreen();
    } catch (err) {
      console.warn(err);
    }
    syncFs();
  };
  syncFs();
  fsBtn.onclick = () => setImmersive(!gameEl.classList.contains('immersive'));
  // Wird das Vollbild über den Browser beendet (z. B. Zurück-Geste), auch den Leisten-Modus zurücksetzen
  const onFsChange = () => {
    if (!document.fullscreenElement && gameEl.classList.contains('immersive')) gameEl.classList.remove('immersive');
    syncFs();
  };
  document.addEventListener('fullscreenchange', onFsChange);
  cleanups.push(() => document.removeEventListener('fullscreenchange', onFsChange));

  // Ton stumm schalten (bleibt über Spiele hinweg erhalten)
  let muted = getPref('rb-mute', false);
  const muteBtn = document.getElementById('mute');
  const applyMute = () => {
    muteBtn.innerHTML = icon(muted ? 'muted' : 'sound');
    muteBtn.title = muted ? 'Ton einschalten' : 'Ton ausschalten';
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
  // Hüllen-Modus kann im laufenden Spiel an- und ausgehen (Einstellungen, Drehen des Handys)
  cleanups.push(hull.onChange(() => input.releaseAll()));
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

  const startKey = takeCartStart(romId);
  // Aus der Sammlung gestartet, aber das passende Modul steckt: auch dann den Spielstand dort sichern
  const cartIn = cartReader && cartWatch.lastKey === romKey(rom) ? cartWatch.lastKey : null;
  const session = { romId, core: c.core, input, canvas, consoleId: rom.console, controlsVisible, setControls, diag, diagEl, unlock, cleanups, cartKey: startKey || cartIn, fromCart: !!startKey, sync: null };
  currentSession = session;
  if (isDiagOn()) startDiag();
  currentSession.autosave = setInterval(autoSave, AUTOSAVE_MS);

  try {
    if (setupPending()) toast('Emulator wird eingerichtet …', 4000);
    await isolationReady; // lädt die Seite beim ersten Öffnen einmal neu
    if (currentSession !== session) return;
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
    await prepareCartSave(session);
    if (boot) await boot.ended;
    if (currentSession !== session) return; // während der Animation verlassen
    // Vom Modul gestartet: mit Vorspann und Menü, außer in den Einstellungen ist „Handy“ gewählt
    const fresh = session.cartWon || (session.fromCart && getSettings().cartStart !== 'phone');
    // Der Zwischenstand kann älter sein als das Modul: dessen Stand vor dem ersten Ersetzen sichern
    if (!fresh && session.sync) session.sync.backup = true;
    await c.core.load(new Uint8Array(rom.bytes), romId, { fresh });
    session.loaded = true;
    await resumeAfterRecovery(romId, c.core);
    applyMute();
    await db.touchRom(romId);
  } catch (err) {
    console.error(err);
    toast('Start fehlgeschlagen: ' + (err.message || err), 10000);
  } finally {
    boot?.hide();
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
  purgeAgain();
  // Den letzten Stand noch aufs Modul bringen. Er wird jetzt festgehalten, bevor ein anderes Spiel lädt.
  if (s.cartKey && s.sync && s.loaded) {
    try {
      const last = s.core.getSave();
      cartTask(() => syncCart({ ...s, core: { getSave: () => last } }, { now: true, onPhone: true }));
    } catch (e) {
      console.warn(e);
    }
  }
}

// ---------- Fenster (Menü, Einstellungen, Rückfragen) ----------

let sheetState = null; // { canClose, onDismiss, onBack, paused } solange ein Fenster offen ist
let sheetWatcher = null;

function dropWatcher() {
  sheetWatcher?.destroy();
  sheetWatcher = null;
}

// Zurück-Geste von Android und Esc-Taste schließen das Fenster, statt das Spiel zu beenden
function watchBack() {
  dropWatcher();
  if (!('CloseWatcher' in window)) return;
  sheetWatcher = new CloseWatcher();
  sheetWatcher.onclose = () => {
    sheetWatcher = null;
    if (sheetState) stepBack();
  };
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sheetState && !('CloseWatcher' in window)) stepBack();
});

function stepBack() {
  if (sheetState.onBack) sheetState.onBack();
  else dismissSheet();
}

function dismissSheet() {
  if (!sheetState) return;
  if (!sheetState.canClose()) return watchBack();
  const { onDismiss } = sheetState;
  closeSheet();
  onDismiss?.();
}

// Öffnet ein Fenster oder ersetzt den Inhalt des offenen. Ein laufendes Spiel hält so lange an.
// back: Unterseite, die zur vorherigen Seite zurückführt; full: ganze Bildschirmhöhe
function sheet({ title, body, back = null, full = false, canClose = () => true, onDismiss = null }) {
  let paused = sheetState?.paused ?? null;
  if (!paused && currentSession) {
    paused = currentSession;
    paused.input.releaseAll();
    paused.core.pause?.().catch?.(() => {});
  }
  sheetState = { canClose, onDismiss, onBack: back, paused };
  overlay.hidden = false;
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="sheet${full ? ' full' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1">
      <header class="sheet-head">
        ${back ? `<button class="icon-btn" id="sheet-back" aria-label="Zurück">${icon('back')}</button>` : ''}
        <h2>${esc(title)}</h2>
        <button class="icon-btn" id="sheet-close" aria-label="Schließen">${icon('close')}</button>
      </header>
      ${body}
    </div>`;
  const el = overlay.querySelector('.sheet');
  overlay.onclick = (e) => {
    if (e.target === overlay) dismissSheet();
  };
  el.querySelector('#sheet-close').onclick = dismissSheet;
  if (back) el.querySelector('#sheet-back').onclick = back;
  watchBack();
  el.focus({ preventScroll: true });
  return el;
}

function closeSheet({ resume = true } = {}) {
  const paused = sheetState?.paused;
  sheetState = null;
  dropWatcher();
  clearOverlay();
  if (!currentSession) return;
  currentSession.input.releaseAll();
  if (resume && paused === currentSession) currentSession.core.play?.().catch?.(() => {});
}

// Rückfrage vor Schritten, die sich nicht zurücknehmen lassen
function ask({ title, text, ok, cancel = 'Abbrechen', danger = false }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'ask';
    d.innerHTML = `
      <form method="dialog">
        <h2>${esc(title)}</h2>
        <p>${esc(text)}</p>
        <div class="ask-actions">
          <button class="btn" value="">${esc(cancel)}</button>
          <button class="btn ${danger ? 'danger' : 'primary'}" value="ok">${esc(ok)}</button>
        </div>
      </form>`;
    document.body.appendChild(d);
    d.onclose = () => {
      d.remove();
      resolve(d.returnValue === 'ok');
    };
    d.showModal();
  });
}

// Auswahl zwischen gleichwertigen Möglichkeiten. Liefert den Wert oder '' beim Schließen.
function choose({ title, text, options }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'ask';
    d.innerHTML = `
      <form method="dialog">
        <h2>${esc(title)}</h2>
        <p>${esc(text)}</p>
        <div class="ask-actions">
          ${options.map(([value, label]) => `<button class="btn" value="${value}">${esc(label)}</button>`).join('')}
        </div>
      </form>`;
    document.body.appendChild(d);
    d.onclose = () => {
      d.remove();
      resolve(d.returnValue);
    };
    d.showModal();
  });
}

// ---------- Bausteine für Listen ----------

const rowText = (label, sub) => `<span class="row-text"><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`;

function row({ id, icon: name, label, sub, value, danger = false }) {
  return `
    <button class="list-row${danger ? ' danger' : ''}" id="${id}">
      ${icon(name)}${rowText(label, sub)}
      ${value ? `<span class="row-value">${esc(value)}</span>` : ''}
      ${danger ? '' : icon('next')}
    </button>`;
}

const switchRow = (id, label, sub, on) => `
  <label class="list-row">
    ${rowText(label, sub)}
    <input type="checkbox" role="switch" class="switch" id="${id}" ${on ? 'checked' : ''}>
  </label>`;

const sliderRow = (id, label, sub, { min, max, step, value }) => `
  <label class="list-row slider">
    ${rowText(label, sub)}
    <output class="row-value" id="${id}-out">${value} %</output>
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}">
  </label>`;

// ---------- Spielmenü ----------

async function openMenu(rom) {
  const states = await db.listStates(rom.id);
  if (currentSession?.romId !== rom.id) return;
  const bySlot = Object.fromEntries(states.map((s) => [s.slot, s]));
  const controlsOn = currentSession.controlsVisible();

  const slotRow = (n) => {
    const s = bySlot[n];
    const auto = n === AUTO_SLOT;
    return `
      <li class="slot">
        <span class="slot-pic">${s?.shot ? shotMarkup(s.shot) : ''}</span>
        <span class="row-text">
          <span>${auto ? 'Automatisch' : `Platz ${n}`}</span>
          <small>${s ? fmtDate(s.savedAt) : auto ? 'alle 5 Minuten' : 'leer'}</small>
        </span>
        ${s ? `<button class="btn" data-load="${n}">Laden</button>` : ''}
        ${auto ? '' : `<button class="btn" data-save="${n}">Speichern</button>`}
      </li>`;
  };
  const tile = (id, name, label) => `<button class="tile" id="${id}">${icon(name)}<span>${label}</span></button>`;

  const el = sheet({
    title: rom.title,
    body: `
      <button class="btn primary wide" id="m-resume">${icon('play')} Weiterspielen</button>
      <h3>Spielstände</h3>
      <ul class="slots">${[AUTO_SLOT, ...SLOTS].map(slotRow).join('')}</ul>
      ${currentSession.sync && cartSaveOn() ? `<p class="hint">Was du im Spiel selbst speicherst, liegt auch auf dem Modul. Stand: ${fmtDate(currentSession.sync.at)}</p>` : ''}
      <div class="tiles">
        ${tile('m-switch', 'swap', 'Spiel wechseln')}
        ${tile('m-settings', 'settings', 'Einstellungen')}
        ${tile('m-backup', 'backup', 'Sicherung')}
        ${hull.isActive() ? '' : tile('m-controls', 'pad', controlsOn ? 'Tasten ausblenden' : 'Tasten einblenden')}
        ${tile('m-reset', 'restart', 'Neu starten')}
        ${tile('m-exit', 'exit', 'Spiel beenden')}
      </div>`,
  });
  const back = () => openMenu(rom);

  el.querySelectorAll('[data-save]').forEach((b) => {
    b.onclick = async () => {
      const n = Number(b.dataset.save);
      const old = bySlot[n];
      const ok = !old || (await ask({
        title: `Platz ${n} überschreiben?`,
        text: `Der bisherige Spielstand (${fmtDate(old.savedAt)}) wird ersetzt.`,
        ok: 'Überschreiben',
      }));
      if (ok) saveSlot(rom, n);
    };
  });
  el.querySelectorAll('[data-load]').forEach((b) => (b.onclick = () => loadSlot(rom, Number(b.dataset.load))));
  const on = (id, fn) => {
    const b = el.querySelector(id);
    if (b) b.onclick = fn;
  };
  on('#m-resume', () => closeSheet());
  on('#m-switch', () => openSwitcher(rom, back));
  on('#m-settings', () => openSettings(back));
  on('#m-backup', () => openBackup(rom, back));
  on('#m-controls', () => {
    currentSession?.setControls(!controlsOn);
    closeSheet();
  });
  on('#m-reset', async () => {
    const ok = await ask({
      title: 'Spiel neu starten?',
      text: 'Es beginnt wieder beim Titelbild. Was du seit dem letzten Speichern gespielt hast, geht verloren.',
      ok: 'Neu starten',
    });
    if (!ok) return;
    closeSheet();
    await currentSession?.core.load(new Uint8Array(rom.bytes), rom.id, { fresh: true });
  });
  on('#m-exit', () => {
    closeSheet({ resume: false });
    exitGame(rom.console);
  });
}

async function openSwitcher(current, back) {
  const roms = (await db.listRoms(current.console)).filter((r) => r.id !== current.id);
  const el = sheet({
    title: 'Spiel wechseln',
    back,
    body: `
      ${roms.length >= SEARCH_FROM ? '<input class="search" id="sw-search" type="search" placeholder="Spiel suchen" aria-label="Spiel suchen">' : ''}
      <div class="rows" id="sw-list"></div>`,
  });
  const list = el.querySelector('#sw-list');
  const draw = (filter = '') => {
    const f = filter.trim().toLowerCase();
    list.innerHTML = roms
      .filter((r) => !f || r.title.toLowerCase().includes(f))
      .map((r) => row({ id: `sw-${r.id}`, icon: 'cart', label: r.title, sub: r.lastPlayed ? fmtDate(r.lastPlayed) : 'noch nie gespielt' }))
      .join('') || `<p class="hint">${roms.length ? 'Kein Spiel gefunden.' : 'Du hast noch kein anderes Spiel.'}</p>`;
    list.querySelectorAll('button').forEach((b) => {
      b.onclick = () => {
        closeSheet({ resume: false });
        go(`#/play/${b.id.slice(3)}`);
      };
    });
  };
  const search = el.querySelector('#sw-search');
  if (search) search.oninput = () => draw(search.value);
  draw();
}

const backupRows = () => `
  ${row({ id: 'b-export', icon: 'backup', label: 'Spielstände sichern', sub: 'Als Datei auf dem Gerät ablegen' })}
  ${row({ id: 'b-import', icon: 'restore', label: 'Sicherung einspielen', sub: 'Ersetzt die Plätze, die in der Datei stehen' })}
  <input type="file" id="b-file" accept=".json,application/json" hidden>`;

function bindBackupRows(el, rom) {
  const file = el.querySelector('#b-file');
  el.querySelector('#b-export').onclick = () => exportStates(rom);
  el.querySelector('#b-import').onclick = () => file.click();
  file.onchange = () => {
    const f = file.files?.[0];
    file.value = '';
    if (f) importStates(rom, f);
  };
}

function openBackup(rom, back) {
  const el = sheet({ title: 'Sicherung', back, body: `<div class="rows">${backupRows()}</div>` });
  bindBackupRows(el, rom);
}

// ---------- Einstellungen ----------

// Was nach dem Einstecken eines Moduls passiert. Auf dem Modul liegt nur, was im Spiel selbst gespeichert
// wurde. Mitten ins Spiel springen geht deshalb nur mit dem Zwischenstand vom Handy.
const CART_START = {
  menu: { label: 'Menü', sub: 'Mit Vorspann und Menü des Spiels, wie auf der Konsole' },
  phone: { label: 'Handy', sub: 'Direkt dort weiter, wo du auf dem Handy aufgehört hast' },
  cart: { label: 'Modul', sub: 'Der Spielstand vom Modul gilt ohne Nachfrage. Weiter geht es im Menü des Spiels' },
};

// Eine Seite für alles, erreichbar von der Startseite und aus dem Spielmenü. Änderungen wirken sofort.

function openSettings(back = null) {
  const s = getSettings();
  const here = () => openSettings(back);
  const hullState = !hull.isCalibrated() ? 'Einrichten' : hull.isOn() ? 'An' : 'Aus';
  const el = sheet({
    title: 'Einstellungen',
    back,
    full: true,
    body: `
      <h3>Steuerung</h3>
      <div class="rows">
        ${row({ id: 's-hull', icon: 'hull', label: 'Hülle mit Tasten', sub: 'Echte Tasten statt Touch-Tasten', value: hullState })}
        <div class="list-row">
          ${rowText('Tastengröße')}
          <span class="segmented" role="radiogroup" aria-label="Tastengröße">
            ${[['s', 'Klein'], ['m', 'Mittel'], ['l', 'Groß']]
              .map(([v, label]) => `<label><input type="radio" name="s-size" value="${v}" ${s.size === v ? 'checked' : ''}><span>${label}</span></label>`)
              .join('')}
          </span>
        </div>
        ${switchRow('s-swap', 'Seiten tauschen', 'Steuerkreuz rechts, A und B links', s.swap)}
        ${switchRow('s-auto', 'Tasten automatisch ausblenden', 'Sobald du Tastatur oder Controller benutzt', s.autohide)}
        ${sliderRow('s-vs', 'Tasten im Querformat tiefer setzen', '', { min: 0, max: 40, step: 2, value: s.vshift })}
      </div>
      <h3>Bild und Ton</h3>
      <div class="rows">
        ${sliderRow('s-vol', 'Lautstärke', '', { min: 0, max: 200, step: 5, value: s.volume })}
        ${switchRow('s-frame', 'Spielrahmen anzeigen', 'Bei Spielen, die einen eigenen Rahmen mitbringen', s.frame)}
      </div>
      <h3>Modul-Leser</h3>
      <div class="rows">
        ${switchRow('s-cart', 'Modul automatisch starten', 'Das Spiel beginnt, sobald du ein Modul einsteckst', cartAutoStart())}
        <div class="list-row">
          ${rowText('Spielstart vom Modul', CART_START[s.cartStart].sub)}
          <span class="segmented" role="radiogroup" aria-label="Spielstart vom Modul">
            ${Object.entries(CART_START)
              .map(([v, { label }]) => `<label><input type="radio" name="s-cart-start" value="${v}" ${s.cartStart === v ? 'checked' : ''}><span>${label}</span></label>`)
              .join('')}
          </span>
        </div>
        ${switchRow('s-cart-save', 'Spielstand aufs Modul sichern', 'Laufend beim Spielen. Der Stand davor bleibt auf dem Handy gesichert', cartSaveOn())}
        ${switchRow('s-cart-purge', 'Spiel beim Abziehen löschen', 'Gilt für eingelesene Module. Spielstände bleiben auf dem Handy', cartPurgeOn())}
      </div>
      <h3>Hilfe</h3>
      <div class="rows">
        ${row({ id: 's-keys', icon: 'keyboard', label: 'Tastatur und Controller' })}
        ${switchRow('s-diag', 'Diagnose im Spiel anzeigen', 'Zählt die erkannten Tastendrücke', isDiagOn())}
      </div>
      <p class="hint">MoReDock ${APP_VERSION}${appVersion()}. Spiele und Spielstände bleiben nur auf diesem Gerät.</p>`,
  });

  const $ = (sel) => el.querySelector(sel);
  const save = (patch) => {
    saveSettings(patch);
    applyLayout(document.getElementById('game'));
  };
  $('#s-hull').onclick = () => openHull(here);
  $('#s-keys').onclick = () => openKeys(here);
  el.querySelectorAll('[name="s-size"]').forEach((r) => (r.onchange = () => save({ size: r.value })));
  $('#s-swap').onchange = (e) => save({ swap: e.target.checked });
  $('#s-auto').onchange = (e) => save({ autohide: e.target.checked });
  $('#s-frame').onchange = (e) => save({ frame: e.target.checked });
  $('#s-vs').oninput = (e) => {
    $('#s-vs-out').textContent = `${e.target.value} %`;
    save({ vshift: Number(e.target.value) });
  };
  $('#s-vol').oninput = (e) => {
    const v = Number(e.target.value);
    $('#s-vol-out').textContent = `${v} %`;
    save({ volume: v });
    currentSession?.core.setVolume?.(v / 100);
  };
  $('#s-cart').onchange = (e) => setPref('rb-cart-auto', e.target.checked);
  el.querySelectorAll('[name="s-cart-start"]').forEach((r) => (r.onchange = () => {
    save({ cartStart: r.value });
    r.closest('.list-row').querySelector('small').textContent = CART_START[r.value].sub;
  }));
  $('#s-cart-save').onchange = (e) => {
    setPref('rb-cart-save', e.target.checked);
    if (e.target.checked && currentSession?.cartKey && !currentSession.sync) toast('Gilt ab dem nächsten Start des Spiels');
  };
  $('#s-cart-purge').onchange = async (e) => {
    const box = e.target;
    if (box.checked) {
      const n = (await cartRomsWithout(cartReader ? cartWatch.lastKey : null)).length;
      const ok = !n || (await ask({
        title: n === 1 ? 'Ein Spiel wird gelöscht' : `${n} Spiele werden gelöscht`,
        text: 'Eingelesene Spiele, deren Modul gerade nicht steckt, werden vom Handy entfernt. Die Spielstände bleiben. Zum Spielen steckst du das Modul wieder ein.',
        ok: 'Einschalten',
        danger: true,
      }));
      if (!ok) {
        box.checked = false;
        return;
      }
    }
    setPref('rb-cart-purge', box.checked);
    purgeAgain();
  };
  $('#s-diag').onchange = (e) => {
    setDiagOn(e.target.checked);
    if (e.target.checked) startDiag();
    else stopDiag();
  };
}

function openKeys(back) {
  sheet({
    title: 'Tastatur und Controller',
    back,
    full: true,
    body: `
      <dl class="keys">${KEYBOARD_HELP.map(([k, v]) => `<dt>${esc(v)}</dt><dd>${k.split(' / ').map((x) => `<kbd>${esc(x)}</kbd>`).join(' oder ')}</dd>`).join('')}</dl>
      <p class="hint">Einen Controller erkennt MoReDock von selbst, sobald du ihn verbindest und eine Taste drückst.</p>`,
  });
}

// ---------- Hüllen-Modus ----------

function openHull(back) {
  const ready = hull.isCalibrated();
  const el = sheet({
    title: 'Hülle mit Tasten',
    back,
    full: true,
    body: `
      <p>Du drückst einmal jede Taste, danach weiß MoReDock, wo sie auf deinem Handy liegt.
      Das Spielbild rückt dann über die Blende.</p>
      ${ready ? `<div class="rows">${switchRow('h-on', 'Hüllen-Modus', 'Ausschalten, wenn das Handy nicht in der Hülle steckt', hull.isOn())}</div>` : ''}
      <button class="btn wide ${ready ? '' : 'primary'}" id="h-setup">${ready ? 'Tasten neu einlernen' : 'Tasten einlernen'}</button>`,
  });
  const toggle = el.querySelector('#h-on');
  if (toggle) toggle.onchange = () => {
    hull.setOn(toggle.checked);
    if (toggle.checked) hull.lockPortrait();
    else hull.unlockOrientation();
  };
  el.querySelector('#h-setup').onclick = startHullSetup;
}

function startHullSetup() {
  if (!matchMedia('(orientation: portrait)').matches) return toast('Bitte das Handy hochkant halten');
  // Das Spiel ist schon angehalten, weil das Fenster davor offen war. closeSheet() lässt es weiterlaufen.
  dropWatcher();
  overlay.className = 'hull-setup';
  overlay.onclick = null;
  // Eigenes Element, damit beim Schließen von außen keine Listener am Overlay hängen bleiben
  const root = document.createElement('div');
  overlay.replaceChildren(root);
  hull.runSetup(root, (saved) => {
    overlay.className = 'overlay';
    closeSheet();
    if (!saved) return;
    if (currentSession) hull.lockPortrait();
    toast('Hüllen-Modus ist an');
  });
}

// Automatischer Speicherstand: läuft im Hintergrund, stört das Spiel nicht.
// Wird vom Timer ohne Argument und beim Beenden mit der Sitzung aufgerufen
async function autoSave(session = currentSession) {
  const s = session;
  if (!s?.loaded) return; // sonst landet der Stand des vorherigen Spiels hier
  try {
    const state = await s.core.createState();
    await db.putState(s.romId, AUTO_SLOT, state, Date.now(), s.core.screenshot?.());
    s.autosaveAt = Date.now();
  } catch (err) {
    console.warn('Auto-Speicherstand fehlgeschlagen', err);
  }
}

async function saveSlot(rom, slot) {
  if (!currentSession) return;
  try {
    const state = await currentSession.core.createState();
    await db.putState(rom.id, slot, state, Date.now(), currentSession.core.screenshot?.());
    closeSheet();
    toast(`Auf Platz ${slot} gespeichert`);
  } catch (err) {
    console.error(err);
    toast('Speichern fehlgeschlagen');
  }
}

async function loadSlot(rom, slot) {
  if (!currentSession) return;
  const rec = await db.getState(rom.id, slot);
  if (!rec) return toast('Dieser Platz ist leer');
  try {
    await currentSession.core.restoreState(rec.state);
    // Der geladene Stand kann älter sein: Was jetzt auf dem Modul liegt, vor dem Ersetzen sichern
    if (currentSession.sync) currentSession.sync.backup = true;
    closeSheet();
    toast(slot === AUTO_SLOT ? 'Automatischen Stand geladen' : `Platz ${slot} geladen`);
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
    return toast('Keine MoReDock-Sicherung');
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
      if (s.sync) cartTask(() => syncCart(s, { now: true })); // vielleicht wird gleich das Modul gezogen
    }
  } else if (resumeOnShow) {
    resumeOnShow = false;
    if (!sheetState) s.core.play?.().catch?.(() => {}); // bei offenem Menü bleibt das Spiel angehalten
  }
});

// ---------- Start ----------

// Erst anmelden: Der Service Worker macht die App offline verfügbar und liefert die Header für den Emulator.
const swRegistered =
  'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')
    ? navigator.serviceWorker.register('./sw.js')
    : null;
swRegistered?.catch((err) => console.warn('Service Worker', err));
isolationReady = ensureIsolated(swRegistered, () => (overlay.hidden || !!currentSession) && !cartBusy);

hull.initHull();
render();
// Ein steckendes Modul startet sofort sein Spiel, das geht erst mit fertig eingerichtetem Emulator
isolationReady.then(initCartWatch);
