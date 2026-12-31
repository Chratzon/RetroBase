# MoReDock

Eine PWA (Progressive Web App) als Retro-Emulator. Läuft im Browser auf Smartphone, Tablet und Desktop und lässt sich auf den Startbildschirm legen.

Verfügbar ist die **Handheld**-Konsole (inkl. Farbversion).

## Funktionen

- Startseite mit allen Spielen als Module, zuletzt gespieltes Spiel oben, kurze Startanimation beim Spielstart
- ROMs lokal hinzufügen (Datei-Dialog, mehrere Dateien auf einmal), gespeichert in IndexedDB
- Modul lesen: echte Spielmodule über den Pico-Modul-Leser (`firmware/dumper`) per USB einlesen, inkl. Spielstand (Chrome, Android über WebUSB)
- Spielstand aufs Modul sichern: Was du im Spiel speicherst, schreibt MoReDock beim Spielen aufs Modul zurück (abschaltbar). Der Stand davor bleibt auf dem Handy gesichert, siehe `js/cartsave.js`
- Eingestecktes Modul startet mit Vorspann und Menü des Spiels. In den Einstellungen wählbar: direkt am Zwischenstand vom Handy weiter oder der Spielstand vom Modul ohne Nachfrage
- Eingelesene Spiele auf Wunsch beim Abziehen des Moduls löschen, Spielstände bleiben
- Android-App (`android/`): startet beim Einstecken des Modul-Lesers von selbst und verbindet ohne Rückfrage
- Hüllen-Modus: Tasten der 3D-gedruckten Hülle einmal einlernen, danach passt sie zum jeweiligen Handy
- Schnellwechsel zwischen Spielen direkt aus dem laufenden Spiel
- Steuerung über:
  - On-Screen-Tasten (Maus und Touch)
  - Tastatur: Pfeiltasten = Steuerkreuz, `X` = A, `Z` = B, `Enter` = Start, `Shift`/`Backspace` = Select
  - Gamepad (Standard-Mapping der Gamepad API, wird automatisch erkannt)
- Spielstände: drei Speicherplätze pro Spiel, lokal gespeichert. Batterie-Saves (SRAM) speichert der Core automatisch.
- Offline-Nutzung über Service Worker

## Starten

Die App ist rein statisch (kein Build-Schritt). Sie braucht nur einen lokalen Webserver, weil ES-Module und Service Worker nicht über `file://` laufen:

```bash
python3 -m http.server 8080
# dann im Browser: http://localhost:8080
```

Für die Nutzung auf dem Handy wird die Seite über HTTPS ausgeliefert (z. B. GitHub Pages). Dann „Zum Startbildschirm hinzufügen“ wählen.

## Projektstruktur

```
index.html              Einstiegspunkt
styles.css              Layout, Startanimation, Steuerung
manifest.webmanifest    PWA-Manifest
sw.js                   Service Worker (App-Shell offline)
js/app.js               Routing, Startseite, Spielansicht, Spielmenü, Einstellungen
js/icons.js             Symbole als Inline-SVG
js/db.js                IndexedDB: ROMs und Spielstände
js/input.js             Eingabe: Tastatur, On-Screen-Tasten, Gamepad
js/hull.js              Hüllen-Modus: Tasten der Hülle einlernen und erkennen
js/cartreader.js        Modul-Leser: USB-Verbindung zum Pico (Web Serial / WebUSB)
js/cartsave.js          Spielstand zwischen Handy und Modul abgleichen
js/pixelout.js          Pixel-Effekt beim Abziehen von Modul oder Leser
js/isolation.js         Wartet beim ersten Öffnen, bis der Emulator starten darf
js/test/                Tests: node --test js/test/*.test.mjs
firmware/dumper/        Firmware für den Pico 2 (Modul-Leser)
android/                Android-Hülle (WebView + USB-Brücke), lädt MoReDock von GitHub Pages
android/tv/             Test-App für Google TV: mGBA nativ, siehe unten
spiele/modulfang/       Kleines eigenes Spiel zum Testen der TV-App (SDCC), Prüfung in pruefen.c
js/cores/handheld.js    Handheld-Core (Adapter um mGBA)
vendor/mgba/           Vendored mGBA 2.5.1 (MPL-2.0, siehe LICENSE)
```

Der Core ist über ein kleines Interface angebunden (`init`, `load`, `setJoypad`, `createState`, `restoreState`, `stop`). Er lässt sich später austauschen.

mGBA nutzt Threads. Dafür braucht die Seite cross-origin isolation (`COOP`/`COEP`). GitHub Pages kann diese Header nicht setzen, deshalb liefert `sw.js` sie aus. Beim allerersten Besuch lädt die Seite deshalb einmal neu.

## Test-App für Google TV

`android/tv` ist eine eigene kleine App, die das Spiel direkt auf einem Google TV Streamer rechnet, statt das Handybild zu übertragen. Sie nutzt mGBA nativ (0.10.5, unverändert, wird beim Bauen aus dem offiziellen Archiv geladen) und misst Bildrate, Rechenzeit und Verzögerung.

- Spiele kommen per WLAN: Der Fernseher zeigt einen QR-Code, das Handy öffnet darüber eine Seite zum Senden. Der Empfang läuft nur, solange die Startseite der App offen ist.
- Bauen: `gradle :tv:assembleRelease` in `android/` (Android SDK mit NDK 27.2.12479018 und CMake 3.31.6)
- Engine auf dem PC prüfen: `cmake -B build android/tv/src/main/cpp && cmake --build build && build/engine_test spiel.gb`
- Testspiel bauen: `make` in `spiele/modulfang` (braucht SDCC). Es kommt mit Steuerkreuz und A aus, also mit der Fernbedienung

## Auf dem Fernseher anzeigen

Das Spiel läuft im Browser und lässt sich auf den Fernseher übertragen. Gesteuert wird weiterhin am Handy.

- **Android (Chrome):** Menü (⋮) → „Übertragen“ bzw. „Cast“ wählen und den Fernseher oder Google Chromecast auswählen. Dabei wird der Browser-Tab übertragen.
- **Google TV / Chromecast:** Funktioniert mit Android wie oben. Vom iPhone aus unterstützt Chrome das nur eingeschränkt.
- **iPhone / iPad:** Bildschirmspiegelung über das Kontrollzentrum auf ein Apple TV (AirPlay). Mit Safari ist das der zuverlässigere Weg.

Bei der Übertragung kann es zu einer kleinen Verzögerung kommen. Das Bild auf dem Fernseher kann also etwas später erscheinen als auf dem Handy.

## Rechtliches zu ROMs

ROMs und Spielstände gehören nicht ins Repository. Die `.gitignore` schließt sie aus. Du fügst deine eigenen Dateien lokal in der App hinzu, und sie verlassen dein Gerät nicht.

## Bekannte Grenzen

- Der Handheld-Core ist mGBA. Die Genauigkeit entspricht dem Upstream-Projekt. Einzelne Spiele können trotzdem Fehler zeigen.
- Audio startet erst nach einer Eingabe (Browser-Vorgabe).
- Auf iOS sind Hintergrundbetrieb und Speicher eingeschränkter als auf Android.
- Ein Modul hat nur einen Spielstand-Speicher, den das Spiel selbst belegt. Aufs Modul kommt deshalb, was im Spiel gespeichert wurde. Die Plätze 1–3 und der automatische Stand bleiben in der App.

## Lizenz

MoReDock steht unter der **GNU General Public License v3.0 (GPL-3.0)**, siehe `LICENSE`.

Der mitgelieferte Handheld-Core mGBA (`vendor/mgba/`) steht unter der **Mozilla Public License 2.0 (MPL-2.0)**, siehe `vendor/mgba/LICENSE`. Die MPL-Dateien bleiben unter der MPL. Sie sind mit der GPL-3.0 dieses Projekts kombinierbar.

## Namensgebung

Die Konsole heißt bewusst generisch „Handheld“, damit keine Marken Dritter verwendet werden. Die Dateiendungen `.gb` und `.gbc` sind technische Formatbezeichnungen und bleiben so.
