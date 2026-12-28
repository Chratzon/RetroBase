# Changelog

## v0.10.0

- Eingesteckte Module starten jetzt mit Vorspann und Menü des Spiels statt mitten im letzten Zwischenstand. Was im Spiel gespeichert wurde, ist dort wie gewohnt da
- Neue Einstellung „Spielstart vom Modul“: Menü (Standard), Handy (direkt am letzten Zwischenstand weiter) oder Modul (der Spielstand vom Modul gilt ohne Nachfrage)
- Behoben: „Neu starten“ im Spielmenü sprang zum letzten Zwischenstand zurück, statt beim Titelbild zu beginnen

## v0.9.0

- Die App heißt jetzt MoReDock (vorher RetroBase) und hat ein neues Logo und ein neues App-Icon
- Spiele, Spielstände und Einstellungen bleiben erhalten. Gesicherte Spielstände aus RetroBase lassen sich weiter importieren
- Android-App 0.3.0: neuer Name und neues Icon

## v0.8.2

- Neuer Schlusseffekt: Ziehst du das Modul oder den Modul-Leser ab, zerfällt das Spielbild in grobe Pixel, wird dunkel und das Spiel schließt sich
- Beim Start vom Modul steht jetzt „Spiel wird geladen“ statt „kopiert“

## v0.8.1

- Behoben: Steckte das Modul schon beim ersten Öffnen, startete das Spiel, bevor der Emulator eingerichtet war („Seite ist nicht cross-origin isolated“). RetroBase wartet jetzt auf die Einrichtung, lädt sich einmal neu und startet dann das Spiel
- Ist die installierte Android-App zu alt für den Emulator, sagt RetroBase das jetzt. Ihre Version steht unten in den Einstellungen

## v0.8.0

- Spielstand aufs Modul sichern: Speicherst du im Spiel, schreibt RetroBase den Stand kurz darauf aufs Modul. Abschaltbar in den Einstellungen. Der Stand, der vorher auf dem Modul lag, bleibt auf dem Handy und lässt sich unter „Modul einlesen“ → „Gesicherte Stände“ zurückholen
- Wird das Modul mitten im Schreiben gezogen, schreibt RetroBase den Stand beim nächsten Einstecken fertig. Liegen auf Modul und Handy verschiedene Stände, fragt die App, welcher gelten soll
- Neue Einstellung „Spiel beim Abziehen löschen“ (standardmäßig aus): Eingelesene Spiele verschwinden vom Handy, sobald das Modul gezogen ist. Spielstände bleiben
- Nur noch die Handheld-Konsole. Die geplante zweite Konsole ist aus der App entfernt
- Neutrale Texte und eine eigene Form für die gezeichnete Konsole

## v0.7.0

- Neues Markendesign: kräftiges Pink für Spielen und die A/B-Tasten, Limette für aktive Schalter und den Fokus, Überschriften in der Schrift Unbounded
- Spielmodule haben eine eigene, neutrale Form mit Kontaktleiste und neue Farben, die gezeichnete Konsole passt dazu
- Schrift auf farbigen Knöpfen ist jetzt dunkel und dadurch besser lesbar. Warnungen und Löschen sind orange statt rot
- Name, App-Icon und die Lage aller Tasten sind unverändert

## v0.6.0

- Neues Design: eigene Farben, Schrift (Rubik) und Symbole. Spiele erscheinen als Module, auf dem Etikett steht das Bild vom letzten Spielen
- Die App öffnet direkt bei deinen Spielen, das zuletzt gespielte steht oben. Die Konsolen sind Reiter auf derselben Seite. Die Startanimation läuft jetzt beim Start eines Spiels (Tippen überspringt sie)
- „Hinzufügen“ bündelt „Modul einlesen“ und „Datei auswählen“. Entfernen und Sicherung eines Spiels liegen unter „…“
- Alle Einstellungen stehen auf einer Seite, erreichbar von der Startseite und aus dem Spielmenü. Neu dort: Hülle, Modul automatisch starten, Tastenbelegung, Diagnose
- Spielmenü: Das Spiel hält an, solange es offen ist. Spielstände zeigen ein Vorschaubild. Vor dem Überschreiben und vor dem Neustart fragt die App nach
- Zurück-Geste und Esc schließen zuerst das offene Fenster. „Zurück“ führt aus dem Spiel immer zur Startseite
- Leiste im Spiel: nur noch Beenden, Ton, Vollbild und Menü, im Hüllen-Modus zusätzlich 🎮
- Große Tasten passen im Hochformat jetzt auf den Bildschirm

## v0.5.0

- Hüllen-Modus für die Hülle mit echten Tasten: Einmal jede Taste der Hülle drücken, dann kennt RetroBase ihre Lage auf diesem Handy. Einrichten in der Bibliothek unter „Hülle“ oder im Spielmenü (☰)
- Im Hüllen-Modus rücken Spielbild, Menüs und Meldungen über die Frontblende. Das Steuerkreuz erkennt auch Diagonalen
- 🎮 in der Leiste schaltet zurück auf die normalen Touch-Tasten, die eingelernten Tasten bleiben gespeichert

## v0.4.1

- Android-App 0.2.0: Emulator läuft jetzt auch in der App. Die WebView kennt keine COOP/COEP-Isolation, deshalb gibt die App SharedArrayBuffer für RetroBase frei (androidx.webkit, Document-Isolation-Policy aus sw.js). Ist die WebView dafür zu alt, nennt die App das Update

## v0.3.5

- Android-App (android/): dünne Hülle, die RetroBase von GitHub Pages lädt. Android startet sie beim Einstecken des Modul-Lesers und verbindet ohne Rückfrage. Der Modul-Leser läuft dort über eine eigene USB-Brücke, weil die WebView kein WebUSB kennt
- Ton startet in der App ohne Antippen

## v0.4.0

- Spielrahmen: Der Rahmen, den manche Spiele um das Bild legen, ist jetzt standardmäßig ausgeblendet. Das Spielbild ist dadurch rund 1,6-mal so groß. Im Menü (☰) lässt er sich mit „Spielrahmen anzeigen“ einblenden

## v0.3.4

- Modul ziehen beendet das Spiel, wenn es vom Modul gestartet wurde. Vorher sichert die App Auto-Speicherstand und Spielstand. Ein kurzer Wackler (unter 2 Sekunden) beendet nichts
- Spiele aus der Bibliothek laufen ohne Modul weiter

## v0.3.3

- Weißes Bild mit traurigem Gesicht (abgestürzte Handy-Grafik): Die App sichert den Spielstand, lädt neu und macht an derselben Stelle weiter. Passiert es gleich noch einmal, kommt ein Hinweis, Chrome neu zu starten
- Nach dem Neuladen mitten im Spiel startet das steckende Modul beim Verlassen nicht noch einmal von selbst

## v0.3.2

- Modul-Leser wird beim Öffnen der App und beim Einstecken ohne Nachfrage verbunden, sobald er einmal erlaubt wurde
- Eingestecktes Modul startet von selbst: Startbild mit Spieltitel, beim ersten Mal wird das Spiel samt Spielstand kopiert, dann startet es von selbst (Tippen startet sofort, „Abbrechen“ bricht ab)
- Ein vorhandener Spielstand auf dem Handy wird dabei nie überschrieben. Automatisches Starten lässt sich unter „Modul lesen“ abschalten

## v0.3.1

- Modul lesen auf Android: nutzt die neue WebUSB-Schnittstelle der Firmware 1.2, die keine andere App (z. B. ein Terminal) belegen kann. Ältere Firmware geht weiter über die serielle Schnittstelle, mit verständlicher Meldung, wenn sie belegt ist

## v0.3.0

- Modul lesen: Spielmodule über den Pico-Modul-Leser (firmware/dumper) per USB einlesen. Am Computer über Web Serial, auf Android über WebUSB
- Der Spielstand des Moduls wird beim Einlesen mit übernommen. Vor dem Ersetzen eines vorhandenen Spielstands fragt die App nach
- Spielstand vom Handy aufs Modul zurückschreiben, mit Sicherung des alten Modul-Spielstands und Gegenprobe
- „Verdrahtung prüfen“ zeigt den Test der Firmware direkt in der App

## v0.2.0

- Handheld-Core ausgetauscht: mGBA 2.5.1 (MPL-2.0) statt WasmBoy. WasmBoy ist entfernt.
- Battery-Saves (SRAM) werden pro Spiel in IndexedDB gespeichert und beim nächsten Start wiederhergestellt
- Automatischer Speicherstand alle 5 Minuten und beim Verlassen des Spiels, im Menü als „Automatisch“ ladbar (getrennt von den Slots 1–3)
- Beim Verlassen der App (Home-Taste) wird das Spiel angehalten und der Ton stummgeschaltet, beim Zurückkehren läuft es weiter
- PWA-Installation: Symbol als PNG (192 und 512 px) ergänzt, damit Android die App korrekt installieren kann
- Sicherung als Datei: Spielstände eines Spiels im Menü („Sicherung speichern“) auf dem Gerät sichern und per „Sicherung laden“ wieder einspielen
- Ton-Taste (Stummschalten) zwischen Select und Start
- Vollbild-Taste blendet Titel und Schnellwechsel aus. Die schmale Leiste mit Vollbild, Steuerung und Menü bleibt über dem Bild. Echtes Vollbild nutzt der Browser, wo er es erlaubt
- Steuerung ein- und ausblenden. Bei Tastatur oder Controller blendet sie sich automatisch aus (im Menü abschaltbar)
- Ein Finger kann vom Steuerkreuz auf die nächste Taste rutschen, ohne abzuheben
- Querformat: Steuerkreuz links, A/B rechts, Steuerung oben am Bildschirmrand. Auf niedrigen Bildschirmen liegt die Steuerung halbtransparent über dem Bild
- Hochformat: Das Bild sitzt oben, die Steuerung nutzt den Platz darunter
- Vollbild quer: Leiste schwebt oben rechts (Ton-Knopf dazu), Select und Start liegen unter dem Bild, das Bild ist größer
- Tastengröße wirkt jetzt auch auf niedrigen Querformat-Bildschirmen (vorher überschrieben)
- Einstellungen im Menü (☰): Lautstärke, Kreuz und A/B tauschen, Tastengröße, Höhe der Steuerung im Querformat, automatisches Ausblenden
- Service Worker liefert die Header für cross-origin isolation aus (nötig für mGBA auf GitHub Pages). Die Seite lädt beim ersten Besuch einmal neu.

## v0.1.4

- Service Worker lädt Updates zuerst aus dem Netz (Cache nur noch als Offline-Fallback)

## v0.1.3

- Diagnose zählt zusätzlich die erkannten Tastendrücke

## v0.1.2

- Diagnose-Anzeige im Spiel (Menü → „Diagnose einblenden“): Bilder pro Sekunde und Zeit von Tastendruck bis zum nächsten Bild
- Audio wird beim ersten Tippen oder Drücken freigegeben

## v0.1.1

- Konsolen umbenannt: „Handheld“ statt Markenname
- Startanimation und Farben neutral gestaltet
- Lizenz: GPL-3.0 (wegen WasmBoy)

Jede Version bekommt ein Git-Tag (`vX.Y.Z`). GitHub erzeugt daraus automatisch eine ZIP-Datei zum Download.

## v0.1.0

- Startscreen mit Konsolenauswahl und Startanimation
- Handheld (inkl. Farbversion) über WasmBoy 0.7.1 (GPL-3.0)
- ROM-Bibliothek mit lokalem Import (IndexedDB)
- Schnellwechsel zwischen Spielen
- Steuerung: On-Screen-Tasten, Tastatur, Gamepad
- Spielstände: drei Slots pro Spiel, lokal gespeichert
- PWA: Manifest, Service Worker, Offline-Shell
