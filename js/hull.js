// Hüllen-Modus: Die 3D-gedruckte Gameboy-Hülle drückt mit echten Tasten auf das Display.
// Man drückt einmal jede Taste der Hülle, die App merkt sich die Stelle und erkennt sie danach wieder.
// Dadurch passt dieselbe Hülle zu unterschiedlich großen Handys.
//
// Gespeichert werden Bildschirm-Koordinaten (screenX/screenY), nicht Koordinaten in der Seite. So bleiben
// die Tasten richtig, wenn die Seite verrutscht (Adressleiste, Vollbild, installierte App).

export const HULL_KEYS = ['up', 'down', 'left', 'right', 'b', 'a', 'select', 'start'];
const PAD = ['up', 'down', 'left', 'right'];

const STORE_KEY = 'rb-hull';
const MIN_DISTANCE = 16; // px; näher liegen zwei Tasten der Hülle nie beieinander

// Maße der Frontblende in mm (hardware/huelle/huelle.scad)
const PAD_TO_A_MM = 46.4;     // a_x - dpad_x
const KEYS_TO_EDGE_MM = 22.3; // Oberkante der Blende (sleeve_h - 0.3) bis Tastenmitte (ctrl_y)

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const screenSize = () => Math.min(screen.width, screen.height); // unabhängig von der Drehung

// ---------- Geometrie ----------

function padShape(p) {
  return {
    x: (p.up.x + p.down.x + p.left.x + p.right.x) / 4,
    y: (p.up.y + p.down.y + p.left.y + p.right.y) / 4,
    rx: (p.right.x - p.left.x) / 2,
    ry: (p.down.y - p.up.y) / 2,
  };
}

// Welche Tasten liegen unter dem Punkt? prev sind die Tasten, die dieser Finger bisher gedrückt hat.
export function hitTest(points, pos, prev = []) {
  const pad = padShape(points);
  let best = 'center';
  let bestDist = dist(pad, pos);
  for (const key of HULL_KEYS) {
    const d = dist(points[key], pos);
    if (d < bestDist) {
      best = key;
      bestDist = d;
    }
  }
  if (bestDist > Math.max(28, dist(points.a, points.b) * 0.8)) return [];
  if (best !== 'center' && !PAD.includes(best)) return [best];

  // Steuerkreuz: nach Richtung vom Mittelpunkt aus, zwischen zwei Armen gelten beide (Diagonale)
  const nx = (pos.x - pad.x) / pad.rx;
  const ny = (pos.y - pad.y) / pad.ry;
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  if (Math.max(ax, ay) < 0.3) return prev.filter((k) => PAD.includes(k)); // Mitte: Richtung beibehalten
  const out = [];
  if (ax > ay * 0.55) out.push(nx < 0 ? 'left' : 'right');
  if (ay > ax * 0.55) out.push(ny < 0 ? 'up' : 'down');
  return out;
}

const NAMES = { up: 'Oben', down: 'Unten', left: 'Links', right: 'Rechts', a: 'A', b: 'B', start: 'Start', select: 'Select' };

// Prüft einen neu eingelernten Punkt. Liefert eine Meldung, wenn er nicht stimmen kann.
export function checkPoint(points, key, pos) {
  for (const other of Object.keys(points)) {
    if (dist(points[other], pos) < MIN_DISTANCE) return `Das war die gleiche Stelle wie „${NAMES[other]}“.`;
  }
  if (key === 'down' && pos.y < points.up.y + MIN_DISTANCE) return '„Unten“ muss unter „Oben“ liegen.';
  if (key === 'right' && pos.x < points.left.x + MIN_DISTANCE) return '„Rechts“ muss rechts von „Links“ liegen.';
  return null;
}

// ---------- Zustand ----------

let data = read(); // { on, points, screen, offset }
let offset = data?.offset ?? { x: 0, y: 0 }; // Lage der Seite auf dem Bildschirm
const listeners = new Set();

function read() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    const ok = d && HULL_KEYS.every((k) => Number.isFinite(d.points?.[k]?.x) && Number.isFinite(d.points[k].y));
    return ok ? d : null;
  } catch {
    return null;
  }
}

function write() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch {
    /* nur für diese Sitzung */
  }
}

// Eingelernt für genau diesen Bildschirm? (anderes Display oder andere Anzeigegröße: neu einlernen)
export const isCalibrated = () => !!data && data.screen === screenSize();
export const isOn = () => isCalibrated() && data.on;
// Die Hülle hält das Handy hochkant, im Querformat gelten die normalen Touch-Tasten.
export const isActive = () => isOn() && matchMedia('(orientation: portrait)').matches;

export function setOn(on) {
  if (!data) return;
  data.on = on;
  write();
  update();
}

function saveCalibration(points) {
  data = { on: true, points, screen: screenSize(), offset };
  write();
  update();
}

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const eventPos = (e) => ({ x: e.screenX, y: e.screenY });

export const buttonsAt = (e, prev) => hitTest(data.points, eventPos(e), prev);

// Höhe des Bereichs am unteren Rand, den die Frontblende verdeckt (px in der Seite)
function coveredHeight() {
  const p = data.points;
  const pad = padShape(p);
  const pxPerMm = dist(pad, p.a) / PAD_TO_A_MM;
  const keysY = (pad.y + p.a.y + p.b.y) / 3;
  const edge = Math.min(keysY - KEYS_TO_EDGE_MM * pxPerMm, p.up.y - 12, p.select.y - 12) - offset.y;
  return Math.round(Math.max(0, Math.min(innerHeight - edge, innerHeight * 0.7)));
}

function update() {
  const active = isActive();
  document.body.classList.toggle('hull-on', active);
  if (active) document.body.style.setProperty('--hull-cover', coveredHeight() + 'px');
  else document.body.style.removeProperty('--hull-cover');
  listeners.forEach((fn) => fn(active));
}

// Drehen verhindern, solange das Handy in der Hülle steckt (geht nur in der installierten App und im Vollbild)
export function lockPortrait() {
  if (!isOn()) return;
  try {
    screen.orientation?.lock?.('portrait')?.catch?.(() => {});
  } catch {
    /* nicht unterstützt */
  }
}

export function unlockOrientation() {
  try {
    screen.orientation?.unlock?.();
  } catch {
    /* nicht unterstützt */
  }
}

export function initHull() {
  window.addEventListener('resize', update);
  window.addEventListener(
    'pointerdown',
    (e) => {
      const next = { x: e.screenX - e.clientX, y: e.screenY - e.clientY };
      if (Math.abs(next.x - offset.x) < 1 && Math.abs(next.y - offset.y) < 1) return;
      offset = next;
      update();
    },
    { capture: true }
  );
  update();
}

// ---------- Einlernen ----------

// Kleines Bild der Hülle; die gesuchte bzw. gedrückte Taste leuchtet
const PICTURE = `
  <svg class="hull-pic" viewBox="0 0 200 84" aria-hidden="true">
    <rect data-key="up" x="36" y="6" width="22" height="25" rx="4"/>
    <rect data-key="down" x="36" y="53" width="22" height="25" rx="4"/>
    <rect data-key="left" x="11" y="31" width="25" height="22" rx="4"/>
    <rect data-key="right" x="58" y="31" width="25" height="22" rx="4"/>
    <rect class="mid" x="35" y="30" width="24" height="24"/>
    <rect data-key="select" x="94" y="16" width="30" height="13" rx="6.5"/>
    <rect data-key="start" x="94" y="38" width="30" height="13" rx="6.5"/>
    <circle data-key="b" cx="148" cy="42" r="12"/>
    <circle data-key="a" cx="180" cy="42" r="12"/>
    <text x="109" y="11">SELECT</text><text x="109" y="62">START</text>
    <text x="148" y="68">B</text><text x="180" y="68">A</text>
  </svg>`;

const PROMPTS = {
  up: 'Steuerkreuz <b>oben</b>',
  down: 'Steuerkreuz <b>unten</b>',
  left: 'Steuerkreuz <b>links</b>',
  right: 'Steuerkreuz <b>rechts</b>',
  b: 'Taste <b>B</b>',
  a: 'Taste <b>A</b>',
  select: '<b>Select</b> (obere kleine Taste)',
  start: '<b>Start</b> (untere kleine Taste)',
};

// Führt durch alle acht Tasten und danach durch eine Probe. root füllt den ganzen Bildschirm;
// alles Sichtbare steht oben, weil die Blende die untere Hälfte verdeckt.
export function runSetup(root, onDone) {
  let points = {};
  let step = 0;
  let testing = false;
  let sample = null;          // laufender Druck beim Einlernen: { id, x, y, n }
  const held = new Map();     // Probe: pointerId -> gedrückte Tasten

  root.innerHTML = `
    <div class="hull-panel">
      <div class="hull-step muted" id="hs-step"></div>
      <div class="hull-prompt" id="hs-prompt" aria-live="polite"></div>
      ${PICTURE}
      <div class="hull-msg" id="hs-msg" aria-live="polite"></div>
      <div class="row" id="hs-actions"></div>
    </div>`;
  const $ = (id) => root.querySelector(id);
  const light = (keys) =>
    root.querySelectorAll('[data-key]').forEach((el) => el.classList.toggle('lit', keys.includes(el.dataset.key)));
  const actions = (list) => {
    $('#hs-actions').innerHTML = list.map(([label, cls], i) => `<button class="btn ${cls}" data-i="${i}">${label}</button>`).join('');
    $('#hs-actions').querySelectorAll('button').forEach((b) => (b.onclick = list[Number(b.dataset.i)][2]));
  };

  function draw(msg = '') {
    $('#hs-msg').textContent = msg;
    if (testing) {
      $('#hs-step').textContent = 'Probe';
      $('#hs-prompt').innerHTML = 'Drücke ein paar Tasten. Leuchtet immer die richtige?';
      light([]);
      actions([
        ['Passt, speichern', 'primary', () => finish(true)],
        ['Nochmal', '', restart],
        ['Abbrechen', 'ghost', () => finish(false)],
      ]);
      return;
    }
    const key = HULL_KEYS[step];
    $('#hs-step').textContent = `Taste ${step + 1} von ${HULL_KEYS.length}`;
    $('#hs-prompt').innerHTML = `Drücke an der Hülle: ${PROMPTS[key]}`;
    light([key]);
    actions([
      ...(step ? [['Zurück', '', back]] : []),
      ['Abbrechen', 'ghost', () => finish(false)],
    ]);
  }

  function restart() {
    points = {};
    step = 0;
    testing = false;
    held.clear();
    draw();
  }

  function back() {
    step--;
    delete points[HULL_KEYS[step]];
    draw();
  }

  function finish(save) {
    if (save) saveCalibration(points);
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerup', onUp);
    root.removeEventListener('pointercancel', onUp);
    root.removeEventListener('contextmenu', onContext);
    onDone(save);
  }

  const showHeld = () => light([...held.values()].flat());

  const onDown = (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    if (testing) {
      held.set(e.pointerId, hitTest(points, eventPos(e)));
      showHeld();
    } else if (!sample) {
      sample = { id: e.pointerId, ...eventPos(e), n: 1 };
    }
  };
  const onMove = (e) => {
    if (testing && held.has(e.pointerId)) {
      held.set(e.pointerId, hitTest(points, eventPos(e), held.get(e.pointerId)));
      showHeld();
    } else if (sample?.id === e.pointerId) {
      sample.x += e.screenX;
      sample.y += e.screenY;
      sample.n++;
    }
  };
  const onUp = (e) => {
    if (held.delete(e.pointerId)) return showHeld();
    if (sample?.id !== e.pointerId) return;
    const pos = { x: sample.x / sample.n, y: sample.y / sample.n }; // Mittelwert über den ganzen Druck
    sample = null;
    if (e.type === 'pointercancel') return;
    const key = HULL_KEYS[step];
    const problem = checkPoint(points, key, pos);
    if (problem) return draw(problem + ' Bitte nochmal.');
    points[key] = pos;
    if (++step === HULL_KEYS.length) testing = true;
    draw();
  };
  const onContext = (e) => e.preventDefault();

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  root.addEventListener('contextmenu', onContext);
  draw();
}
