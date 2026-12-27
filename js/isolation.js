// mGBA nutzt Threads und braucht dafür cross-origin isolation. Die Header dazu liefert sw.js, denn
// GitHub Pages kann sie nicht setzen. Beim allerersten Öffnen ist der Service Worker noch nicht da:
// Die Seite wartet dann auf ihn und lädt sich einmal neu. Bis dahin darf kein Spiel starten.

import { native } from './cartreader.js';

const RELOAD_KEY = 'rb-coi-reload';
const RELOAD_GAP_MS = 60 * 1000; // höchstens ein Neuladen pro Minute, sonst droht eine Endlosschleife
const WAIT_MS = 60 * 1000; // so lange darf die Einrichtung bei langsamem Netz dauern

export const isIsolated = () => !!self.crossOriginIsolated;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// In der Android-App kann nur die Hülle den nötigen Speicher freigeben. Neuladen hilft dort nicht.
function appProblem() {
  const app = native();
  if (!app) return null;
  if (!app.isolation) {
    return 'Diese RetroBase-App ist zu alt für den Emulator. Bitte die neue App-Version (ab 0.2.0) installieren.';
  }
  if (app.isolation() === 'unsupported') {
    return 'Die Android-WebView ist zu alt für den Emulator. Bitte im Play Store „Android System WebView“ aktualisieren und die App neu starten.';
  }
  return null;
}

function mayReload() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) || 0) < RELOAD_GAP_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    return true;
  } catch {
    return false; // ohne Speicher lieber nicht in eine Schleife laufen
  }
}

// Fehlt nur noch der Service Worker?
export const setupPending = () => !isIsolated() && !appProblem();

// Fehlertext für den Spielstart, falls die Seite nicht isoliert ist
export function isolationError() {
  return appProblem() || 'Der Emulator ist noch nicht eingerichtet. Bitte Internet prüfen, RetroBase ganz schließen und neu öffnen.';
}

// registered: Promise der Service-Worker-Anmeldung (oder null). canReload: false, solange Neuladen etwas abbrechen würde.
// Kommt nur zurück, wenn die Seite isoliert ist oder es nicht werden kann. Sonst lädt sie neu.
export async function ensureIsolated(registered, canReload) {
  if (isIsolated() || !registered || appProblem()) return;
  const ready = await Promise.race([
    registered.then(() => navigator.serviceWorker.ready).then(() => true, () => false),
    sleep(WAIT_MS).then(() => false),
  ]);
  if (!ready) return;
  while (!canReload()) await sleep(500);
  if (!mayReload()) return;
  location.reload();
  await new Promise(() => {}); // bis die neue Seite da ist, nichts mehr starten
}
