// RetroBase – Haupt-App: Startscreen, Konsolen-Animation, Bibliothek, Spielansicht.
// Routing über den URL-Hash, damit der Zurück-Button (Android/Browser) funktioniert.

import * as db from './db.js';
import { createInput, KEYBOARD_HELP } from './input.js';
import { handheldCore } from './cores/handheld.js';
import { cubeCore } from './cores/cube.js';

const CONSOLES = {
  hh: { core: handheldCore, label: 'Handheld', theme: 'thumb-hh', bootClass: 'hh', color: '#b8e05a', extensions: '.gb,.gbc', desc: 'Klassische Handheld-Spiele, inkl. Farbversion.' },
  cube: { core: cubeCore, label: 'Cube', theme: 'thumb-cube', bootClass: 'cube', color: '#8e7ad0', extensions: '.iso,.gcm,.rvz', desc: 'Würfel-Konsole mit Disc-Format (Core folgt).' },
};

const SLOTS = [1, 2, 3];

const app = document.getElementById('app');
const overlay = document.getElementById('overlay');

// ---------- Hilfsfunktionen ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2300);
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

const SETTINGS_DEFAULT = { volume: 100, swap: false, size: 'm', vshift: 0, autohide: true };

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
  document.getElementById('ctl-toggle').onclick = () => setControls(!controlsVisible());

  const cleanups = [];

  // Vollbild: blendet die obere Leiste aus. Wo der Browser es erlaubt, wird zusätzlich echtes Vollbild genutzt.
  // Auf dem iPhone fehlt die Vollbild-Schnittstelle, dort wirkt nur der Leisten-Modus.
  const fsBtn = document.getElementById('fs');
  const syncFs = () => {
    const on = gameEl.classList.contains('immersive');
    fsBtn.classList.toggle('active', on);
    fsBtn.title = on ? 'Vollbild beenden' : 'Vollbild';
  };
  // Ton-Knopf wandert im Vollbild in die Leiste oben rechts, sonst zu Select und Start
  const placeMute = () => {
    const immersive = gameEl.classList.contains('immersive');
    if (immersive) gameEl.querySelector('.game-bar').insertBefore(muteBtn, document.getElementById('menu'));
    else gameEl.querySelector('.pills').appendChild(muteBtn);
    muteBtn.classList.toggle('bar-mute', immersive);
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
  cleanups.push(input.bindPadButtons(document.getElementById('controls')));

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

  currentSession = { romId, core: c.core, input, canvas, consoleId: rom.console, diag, diagEl, unlock, cleanups };
  if (isDiagOn()) startDiag();
  currentSession.autosave = setInterval(autoSave, AUTOSAVE_MS);

  try {
    await c.core.init(canvas, {
      onFrame: () => {
        diag.frames++;
        if (diag.pendingInputAt !== null) {
          diag.lastLatency = performance.now() - diag.pendingInputAt;
          diag.pendingInputAt = null;
        }
      },
    });
    await c.core.load(new Uint8Array(rom.bytes), romId);
    applyMute();
    await db.touchRom(romId);
  } catch (err) {
    console.error(err);
    toast('Start fehlgeschlagen: ' + (err.message || err));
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

render();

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
