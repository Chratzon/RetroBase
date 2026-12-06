# Cartridge-Hülle fürs Handy (3D-Druck)

Eine Hülle, die man **von unten auf das Handy schiebt**. Unten steckt dabei automatisch ein USB-C-Stecker ins Handy, hinten sitzt ein verschraubtes Fach mit dem Raspberry Pi Pico 2, der Elektronik und einem **Schacht für echte Spielmodule**. Das Modul steckt man wie beim alten Handheld **von oben hinten** ein, das Etikett ist durch ein Fenster im Deckel zu sehen.

![Ansicht hinten](bilder/ansicht_hinten.png)

| Vorne | Deckel ab | Alle Teile |
|---|---|---|
| ![vorne](bilder/ansicht_vorne.png) | ![offen](bilder/offen_hinten.png) | ![Explosion](bilder/explosion.png) |

Alles ist **parametrisch** in [`huelle.scad`](huelle.scad) (OpenSCAD). Die fertigen STL-Dateien in [`stl/`](stl/) passen zum **Galaxy A54 ohne Schutzhülle**. Für ein anderes Handy oder eine Schutzhülle nur zwei Zahlen ändern (siehe unten) und neu exportieren.

## Designentscheidungen

| Frage | Entscheidung | Warum |
|---|---|---|
| Hoch- oder Querformat? | **Hochformat** | Bild oben, Touch-Tasten unten, Modul hinten: das ist das klassische Handheld-Gefühl. Die Hülle ist unten dicker und liegt gut in der Hand. |
| Wie passt sich die Hülle ans Handy an? | **Austauschbare Einsätze** (lila) in Schwalbenschwanz-Nuten, **mit Federbögen** | Der Grundkörper bleibt immer gleich. Die Einsätze werden aus *deinen* Handymaßen berechnet. Die Federn drücken von beiden Seiten gleich stark, dadurch sitzt das Handy von selbst mittig, und kleine Messfehler gleichen sie aus. Ist zu wenig Platz für eine Feder (sehr breites Handy), wird automatisch ein massiver Einsatz erzeugt. |
| Handy mit Schutzhülle? | **Ja**, bis ca. 84 × 12 mm | Einfach Breite und Dicke *mit* Schutzhülle eintragen. Passt das Handy nicht mehr, `pocket_w` / `pocket_d` vergrößern. |
| Wie hält das Handy vorne? | Unten eine 3,5 mm Lippe, seitlich greifen die Einsätze 2 mm über den Rand | Das Display bleibt fast komplett frei für die Touch-Steuerung. |
| Wie kommt der USB-Stecker ins Handy? | **Gewinkelter USB-C-Stecker** in einem eigenen Halter (rot) im Boden | Beim Aufschieben steckt er automatisch. Der Halter wird mit einer Schraube von unten festgehalten und kann bei Bedarf in der Höhe angepasst werden. |
| Öffnen / Verschrauben | Rückdeckel mit **6 × M3-Schrauben** in Gewindeeinsätzen | Lässt sich beliebig oft öffnen, ohne dass das Gewinde ausreißt. |
| Physische Tasten? | **Nein (vorerst)** | Die App hat Touch-Tasten und Gamepad-Unterstützung. Später könnte der Pico zusätzlich Tasten als USB-Gamepad melden, dann bekäme die Hülle unten Knöpfe. |
| Druck ohne Stützmaterial? | **Ja** | Jedes Teil hat eine Lage, in der es ohne Stützen druckt (ist in den STL-Dateien schon so gedreht). |

## Stückliste

| Teil | Anzahl | Hinweis |
|---|---|---|
| Raspberry Pi Pico 2 | 1 | |
| 74HC595 (DIP-16) | 2 | |
| Lochrasterplatine **5 × 7 cm** | 1 | Pico und die beiden Chips kommen darauf |
| Modulschacht (32-polig, Ersatzteil für den klassischen Handheld) | 1 | **Unbedingt nachmessen**, siehe unten |
| Kabel **USB-C (90° gewinkelt) auf Micro-USB**, kurz (10 bis 25 cm), **Datenkabel** | 1 | Der USB-C-Stecker muss so abgewinkelt sein, dass das Kabel zur *flachen* Seite rausgeht |
| Gewindeeinsätze M3 (z. B. 4 mm außen, 5–6 mm lang) | 6 | werden mit dem Lötkolben eingeschmolzen |
| Senkkopfschrauben M3 × 8 | 6 | Deckel |
| Senkkopfschraube M3 × 6 | 1 | USB-Halter von unten |
| Schrauben M2,5 × 6 (schneidend) | 4 | Lochrasterplatine |

## Drucken

| Datei | Anzahl | Material |
|---|---|---|
| `stl/body.stl` | 1 | PETG oder PLA, steht aufrecht, Brim empfohlen |
| `stl/cover.stl` | 1 | PETG oder PLA, Außenseite liegt unten |
| `stl/shim_left.stl`, `stl/shim_right.stl` | je 1 | **PETG** (federt besser als PLA) |
| `stl/back_shim.stl` | **2** | **PETG** |
| `stl/usb_carrier.stl` | 1 | PETG oder PLA |
| `stl/slot_test.stl` | 1 | *zuerst drucken!* Kleines Probestück, nur der Halter für den Modulschacht |

Empfehlung: 0,2 mm Schichthöhe, 3 Wände (Perimeter), 20 % Füllung. Gesamt etwa 110 g Filament.

**Tipp:** Erst `slot_test.stl` drucken (dauert unter einer Stunde) und den Modulschacht reinstecken. Wenn das passt, den großen Grundkörper drucken.

## An dein Handy anpassen

1. [OpenSCAD](https://openscad.org) installieren und `huelle.scad` öffnen.
2. Rechts im **Customizer** unter „Handy“ eintragen:
   - `phone_w`: Breite des Handys **mit Schutzhülle**, mit dem Messschieber gemessen
   - `phone_t`: Dicke **mit Schutzhülle** (ohne Kamerabuckel)
3. Unten in der Konsole stehen die berechneten Einsatz-Dicken und die Gesamtmaße.
4. Oben `part` auf das gewünschte Teil stellen, **F6** (Rendern), dann **F7** (STL speichern).

Oder alles auf einmal (Linux/macOS):

```bash
./export.sh -D phone_w=80.5 -D phone_t=11.8
```

Für ein anderes Handy oder eine andere Schutzhülle musst du nur die **Einsätze** (und eventuell den USB-Halter) neu drucken. Der Grundkörper bleibt.

## Zusammenbau

1. **Gewindeeinsätze** mit dem Lötkolben (ca. 220 °C) in die 6 Schraubdome im Fach drücken.
2. **USB-Kabel:** Den gewinkelten USB-C-Stecker in den roten Halter legen (Spitze nach oben, Kabel nach hinten) und mit etwas Heißkleber fixieren. Den Halter von oben in den Schacht im Boden der Tasche setzen, das Kabel läuft durch den Kanal nach hinten ins Fach. Von unten mit der M3 × 6 Schraube festschrauben.
3. **Modulschacht** von hinten in seinen Halter (oberhalb der Platine) schieben, Pins zeigen nach unten Richtung Platine. Er sitzt so herum wie im Original-Gerät: das Modul wird mit dem Etikett nach hinten eingesteckt.
4. **Lochrasterplatine** mit Pico und den beiden 74HC595 auf die vier Abstandshalter schrauben. Den Pico so platzieren, dass seine Micro-USB-Buchse nach unten zeigt. Dann mit dem Kabel verbinden.
5. Die 32 Leitungen vom Modulschacht zur Platine löten (Schaltplan folgt separat).
6. **Deckel** aufsetzen und mit den 6 M3 × 8 Schrauben verschrauben. Der Deckel drückt den Modulschacht dabei fest in seinen Halter.
7. **Einsätze** von oben in die Nuten schieben: die zwei seitlichen und die zwei Rücken-Federn.
8. Handy von oben in die Tasche schieben, bis der USB-C-Stecker einrastet.

## Wichtig: noch nachmessen

- **Modulschacht:** Die Maße des Ersatzteils (`conn_w`, `conn_d`, `conn_h`) sind geschätzt (64 × 10 × 12 mm). Bitte mit dem Messschieber nachmessen und eintragen, dann `slot_test` drucken.
- **USB-C-Stecker:** Gehäusegröße des gewinkelten Steckers (`ovm_w`, `ovm_h`, `ovm_front`) nachmessen. Wenn der Stecker nicht tief genug ins Handy geht (z. B. wegen dicker Schutzhülle), `plug_raise` etwas erhöhen.
- **Lochrasterplatine:** Abstand der Befestigungslöcher vom Rand (`pcb_hole_inset`, Standard 2,5 mm).
- **Kabel:** Es muss ein **Datenkabel** sein (reine Ladekabel haben keine Datenleitungen). Das Handy arbeitet dabei als USB-Host (OTG), das kann das A54.
- Den Pico für ein Firmware-Update in den BOOTSEL-Modus zu bringen geht nur bei offenem Deckel.

## Maße (Standard-Einstellung)

Außen ca. **92 × 123 × 35 mm** (B × H × T, ohne herausstehendes Modul). Das Modul ragt oben 25 mm heraus. Die Tasche reicht 55 mm am Handy hoch, das Elektronikfach 109 mm.
