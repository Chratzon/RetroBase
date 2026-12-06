// =====================================================================
//  RetroBase Cartridge-Hülle  (Sleeve für Smartphone + Modul-Dumper)
// ---------------------------------------------------------------------
//  Parametrisches OpenSCAD-Modell. Öffnen in OpenSCAD, rechts im
//  "Customizer" die Werte anpassen, F6 (Rendern), dann F7 (STL export).
//
//  Koordinaten (für alle Teile gleich, "Einbaulage"):
//    X = Breite des Handys (0 = Mitte)
//    Y = Länge des Handys  (0 = Unterkante des Handys / Boden der Tasche)
//    Z = Dicke             (0 = Displayseite des Handys, +Z = nach hinten)
//
//  Anleitung, STL-Dateien und Bilder liegen bewusst nicht im Repo,
//  sondern in den Projektdateien (huelle/Anleitung.md).
//
//  Teile:  body        Grundkörper (Tasche + Rucksack-Modul hinten)
//          cover       Rückdeckel (wird verschraubt)
//          shim_left / shim_right   seitliche Einsätze (Federn oder massiv)
//          back_shim   Rücken-Feder (2x drucken)
//          usb_carrier Halter für den gewinkelten USB-C-Stecker
//          slot_test   kleines Teststück: nur der Modulschacht + Halter
// =====================================================================

/* [Was soll angezeigt / exportiert werden?] */
// assembly = Vorschau zusammengebaut, exploded = auseinandergezogen
part = "assembly"; // [assembly, open, exploded, body, cover, shim_left, shim_right, back_shim, usb_carrier, slot_test]

/* [Handy (mit oder ohne Schutzhülle messen!)] */
// Breite des Handys inkl. Schutzhülle (Galaxy A54 ohne Hülle: 76.7)
phone_w = 76.7;
// Dicke des Handys inkl. Schutzhülle (Galaxy A54 ohne Hülle: 8.2; Kamerabuckel ignorieren)
phone_t = 8.2;
// Länge des Handys (nur für die Vorschau)
phone_l = 158.2;
// USB-C-Buchse: seitlicher Versatz von der Mitte (meist 0)
port_x = 0;
// USB-C-Buchse: Abstand Displayseite -> Buchsenmitte. -1 = automatisch (halbe Dicke)
port_z = -1;

/* [Grundkörper] */
// Innenbreite der Tasche (größtes Handy+Hülle, das passen soll, + ca. 4 mm)
pocket_w = 86;
// Innentiefe der Tasche (dickstes Handy+Hülle, das passen soll, + ca. 1 mm)
pocket_d = 13;
// Wie weit die Seitenwände am Handy hochgehen
sleeve_h = 55;
// Wandstärke seitlich
side_wall = 3;
// Wand zwischen Handy und Elektronik
back_wall = 3;
// Stärke der vorderen Kante (Displayseite)
front_t = 2;
// Höhe der unteren vorderen Lippe (deckt den Rand unter dem Display ab)
lip_bottom = 3.5;
// Höhe des Bodens unter dem Handy (Platz für USB-Stecker + Kabel)
floor_h = 12;
// Rundungsradius außen
round_r = 3;

/* [Elektronik-Fach hinten] */
// Innentiefe des Elektronik-Fachs
mod_d = 15;
// Dicke des Rückdeckels
cover_t = 2.4;
// Lochrasterplatine: Breite (X)
pcb_w = 70;
// Lochrasterplatine: Höhe (Y)
pcb_h = 50;
// Abstand der Befestigungslöcher vom Platinenrand
pcb_hole_inset = 2.5;
// Höhe der Abstandshalter unter der Platine (Platz für Lötstellen)
standoff_h = 3;
// Platz unterhalb der Platine für den Micro-USB-Stecker am Pico
usb_zone = 20;
// Abstand Platine -> Modulschacht (Platz für die Pins des Schachts)
conn_gap = 6;

/* [Modulschacht (Ersatzteil NACHMESSEN!)] */
// Schacht-Bauteil: Gesamtbreite (X)
conn_w = 64;
// Schacht-Bauteil: Tiefe (Z)
conn_d = 10;
// Schacht-Bauteil: Höhe ohne Pins (Y)
conn_h = 12;
// Wie tief das Modul im Schacht steckt
cart_insert = 7;
// Wie weit das Modul oben herausschaut (zum Greifen)
cart_out = 25;

/* [Spielmodul] */
cart_w = 57;
// 7.8 für klassische graue Module, 9 für die etwas dickeren Farb-Module
cart_t = 9;
cart_l = 65;
cart_clear = 0.6;

/* [Seiten-Einsätze] */
// auto = Feder wenn genug Platz, sonst massiv
shim_style = "auto"; // [auto, spring, solid]
// Wie weit der Einsatz vorne über den Handyrand greift
shim_lip = 2;
// Vorspannung der Federn (mm, pro Seite)
spring_pre = 0.6;
// Stärke der Federzunge (1.2 für PETG, 1.6 für PLA)
leaf_t = 1.2;
// Anzahl der Federbögen pro Einsatz
leaf_n = 2;

/* [USB-C-Stecker (90° gewinkelt, Kabel geht zur flachen Seite raus)] */
// Breite des Steckergehäuses (X)
ovm_w = 12;
// Dicke des Steckergehäuses (Y, also senkrecht)
ovm_h = 6.5;
// Wie weit das Gehäuse vor die Steckermitte ragt (Richtung Display)
ovm_front = 4;
// Stecker etwas höher (+) oder tiefer (-) setzen
plug_raise = 0;

/* [Schrauben] */
// Loch für Gewindeeinsätze M3 (4.0) oder direkt M3 schneidend (2.6)
insert_d = 4.0;
insert_depth = 6;

/* [Hidden] */
$fn = 40;
eps = 0.01;
clr = 0.25;                      // Spiel zwischen gedruckten Teilen

// ---------- abgeleitete Maße ----------
PZ   = port_z < 0 ? phone_t / 2 : port_z;
OW   = pocket_w + 2 * side_wall;   // Außenbreite
floor_t = 1.6;                     // Bodenstärke unter Hohlräumen
top_t   = 2.4;                     // Deckelstärke oben am Modul
z_m0 = pocket_d + back_wall;       // Elektronikfach vorne
z_m1 = z_m0 + mod_d;               // Elektronikfach hinten (= Deckel innen)
y_in0 = -floor_h + floor_t;        // Innenboden Elektronikfach
pcb_y0 = y_in0 + usb_zone;
pcb_y1 = pcb_y0 + pcb_h;
conn_y0 = pcb_y1 + conn_gap;
conn_y1 = conn_y0 + conn_h;
cart_zc = z_m0 + conn_d / 2;       // Modul-Mitte in Z
cart_y0 = conn_y1 - cart_insert;
module_top = cart_y0 + cart_l - cart_out;
side_st = (pocket_w - phone_w) / 2;          // Dicke Seiten-Einsatz
back_st = pocket_d - phone_t;                // Dicke Rücken-Einsatz
base_t = 1.6;                                // Grundplatte der Einsätze
groove_d = 1.4; groove_a = 4; groove_b = 6;  // Schwalbenschwanz-Nut
back_groove_x = 22;
carrier_w = 18;
carrier_z0 = 0.6;
boss_d = 7.5;
boss_x = pocket_w / 2 - boss_d / 2 + 0.5;   // 0.5 mm in die Wand eingebettet
boss_pos = [
    [-boss_x, y_in0 + boss_d / 2 - 0.5], [boss_x, y_in0 + boss_d / 2 - 0.5],
    [-boss_x, (pcb_y1 + conn_y0) / 2 + 2], [boss_x, (pcb_y1 + conn_y0) / 2 + 2],
    [-boss_x, module_top - top_t - boss_d / 2 + 0.5], [boss_x, module_top - top_t - boss_d / 2 + 0.5]
];
pcb_holes = [for (sx = [-1, 1], sy = [0, 1])
    [sx * (pcb_w / 2 - pcb_hole_inset), sy == 0 ? pcb_y0 + pcb_hole_inset : pcb_y1 - pcb_hole_inset]];

echo(str("Seiten-Einsatz: ", side_st, " mm  |  Rücken-Einsatz: ", back_st, " mm"));
echo(str("Gesamtmaße: B ", OW, " x H ", module_top + floor_h, " x T ", z_m1 + cover_t + front_t, " mm"));
assert(side_st >= 0, "Handy ist breiter als die Tasche: pocket_w vergrößern");
assert(back_st >= 0, "Handy ist dicker als die Tasche: pocket_d vergrößern");

// ---------- Helfer ----------
module box(x0, x1, y0, y1, z0, z1)
    translate([min(x0, x1), min(y0, y1), min(z0, z1)]) cube([abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)]);

// Quader mit runden Kanten, Unterseite (−Y) flach
module rbox(x0, x1, y0, y1, z0, z1, r) {
    hull() for (x = [x0 + r, x1 - r], z = [z0 + r, z1 - r]) {
        translate([x, y0, z]) rotate([-90, 0, 0]) cylinder(r = r, h = eps);
        translate([x, y1 - r, z]) sphere(r);
    }
}

// Schwalbenschwanz-Profil (2D): Öffnung a an Fläche, Breite b in Tiefe d
module dovetail2d(a, b, d) { polygon([[-a / 2, 0], [a / 2, 0], [b / 2, d], [-b / 2, d]]); }

// Federbögen (2D): x = Auslenkung von der Grundplatte, y = Höhe
module leaf2d(reach, h, n, t) {
    L = (h - 4) / n;
    for (i = [0 : n - 1]) translate([0, 2 + i * L]) {
        steps = 24;
        outer = [for (k = [0 : steps]) [reach * sin(180 * k / steps), L * k / steps]];
        inner = [for (k = [steps : -1 : 0]) [max(0, reach * sin(180 * k / steps) - t) - eps, L * k / steps]];
        polygon(concat(outer, inner));
    }
}

// ---------- Außenformen ----------
module shell_sleeve() rbox(-OW / 2, OW / 2, -floor_h, sleeve_h, -front_t, z_m0, round_r);
module shell_module() rbox(-OW / 2, OW / 2, -floor_h, module_top, pocket_d, z_m1 + cover_t, round_r);

// ---------- Grundkörper ----------
module body_raw() {
    difference() {
        union() {
            difference() {
                union() { shell_sleeve(); shell_module(); }
                // Handy-Tasche
                box(-pocket_w / 2, pocket_w / 2, 0, 500, 0, pocket_d);
                // vorne offen (über der unteren Lippe)
                box(-pocket_w / 2, pocket_w / 2, lip_bottom, 500, -50, eps);
                // Elektronikfach
                box(-pocket_w / 2, pocket_w / 2, y_in0, module_top - top_t, z_m0, 500);
                // Nuten für die Seiten-Einsätze
                for (s = [-1, 1])
                    translate([s * pocket_w / 2, -eps, pocket_d / 2]) rotate([-90, 0, 0])
                        linear_extrude(500) rotate(s > 0 ? -90 : 90) dovetail2d(groove_a, groove_b, groove_d);
                // Nuten für die Rücken-Federn
                for (s = [-1, 1])
                    translate([s * back_groove_x, -eps, pocket_d]) rotate([-90, 0, 0])
                        linear_extrude(module_top - top_t) rotate(180) dovetail2d(groove_a, groove_b, groove_d);
                // Schacht für den USB-Halter
                box(port_x - carrier_w / 2, port_x + carrier_w / 2, y_in0, 1, carrier_z0, pocket_d + eps);
                // Kabelkanal nach hinten ins Elektronikfach
                box(port_x - 7, port_x + 7, y_in0, 0, pocket_d - 1, z_m0 + 1);
                // Öffnung oben für das Spielmodul
                box(-cart_w / 2 - cart_clear, cart_w / 2 + cart_clear, module_top - top_t - 1, module_top + 1,
                    cart_zc - cart_t / 2 - cart_clear, cart_zc + cart_t / 2 + cart_clear);
                // Schallkanäle für Lautsprecher/Mikrofon an der Handy-Unterseite
                for (s = [-1, 1])
                    box(s > 0 ? carrier_w / 2 + 2 : -32, s > 0 ? 32 : -carrier_w / 2 - 2, -2, eps, -10, pocket_d / 2 + 3);
            }
            // --- Innenleben ---
            // Schraubdome für den Deckel
            for (p = boss_pos) translate([p[0], p[1], z_m0 - eps]) cylinder(d = boss_d, h = mod_d + eps);
            // Abstandshalter für die Lochrasterplatine
            for (p = pcb_holes) translate([p[0], p[1], z_m0 - eps]) cylinder(d = 5, h = standoff_h + eps);
            // Führungsschienen für das Spielmodul
            for (s = [-1, 1])
                box(s * (cart_w / 2 + cart_clear), s * (cart_w / 2 + cart_clear + 2), conn_y1, module_top - top_t + eps,
                    z_m0 - eps, z_m1);
            // Halter für den Modulschacht (Enden, mit Auflage unten und oben)
            for (s = [-1, 1]) {
                xa = s * (conn_w / 2 + clr); xb = s * (conn_w / 2 + clr + 3);
                box(min(xa, xb), max(xa, xb), conn_y0 - 2, conn_y1 + 1.5, z_m0 - eps, z_m0 + conn_d);
                // Auflage unten (Pins bleiben frei)
                xc = s * (conn_w / 2 - 3);
                box(min(xc, xb), max(xc, xb), conn_y0 - 2, conn_y0, z_m0 - eps, z_m0 + conn_d);
                // Halte-Nase oben
                box(min(xc, xb), max(xc, xb), conn_y1 + clr, conn_y1 + 1.5 + clr, z_m0 - eps, z_m0 + conn_d);
            }
        }
        // Löcher für Gewindeeinsätze
        for (p = boss_pos) translate([p[0], p[1], z_m1 - insert_depth]) cylinder(d = insert_d, h = insert_depth + 1);
        // Vorbohrungen Platine (M2.5 schneidend)
        for (p = pcb_holes) translate([p[0], p[1], z_m0 - 1.5]) cylinder(d = 2.2, h = standoff_h + 2);
        // Schraube von unten für den USB-Halter (M3 Senkkopf)
        translate([port_x, -floor_h - eps, (carrier_z0 + pocket_d) / 2 + 1]) rotate([-90, 0, 0]) {
            cylinder(d = 3.4, h = floor_t + 1);
            cylinder(d1 = 6.4, d2 = 3.4, h = 1.6);
        }
    }
}
module body() intersection() { body_raw(); box(-500, 500, -500, 500, -500, z_m1); }

// ---------- Rückdeckel ----------
module cover() {
    win_x = cart_w / 2 - 5;
    difference() {
        union() {
            intersection() { shell_module(); box(-500, 500, -500, 500, z_m1, 500); }
            // Zentrier-Rand, greift ins Fach
            difference() {
                box(-pocket_w / 2 + clr, pocket_w / 2 - clr, y_in0 + clr, module_top - top_t - clr, z_m1 - 2, z_m1 + eps);
                box(-pocket_w / 2 + 1.8, pocket_w / 2 - 1.8, y_in0 + 1.8, module_top - top_t - 1.8, z_m1 - 3, z_m1 + 1);
                for (p = boss_pos) translate([p[0], p[1], z_m1 - 3]) cylinder(d = boss_d + 1, h = 4);
                box(port_x - 8, port_x + 8, y_in0, y_in0 + 3, z_m1 - 3, z_m1 + 1);   // Kabel
                for (s = [-1, 1]) box(s * (cart_w / 2), s * (cart_w / 2 + 3), conn_y1 - 1, 500, z_m1 - 3, z_m1 + 1);
            }
            // drückt den Modulschacht in seinen Halter
            box(-conn_w / 2 + 4, conn_w / 2 - 4, conn_y0 + 2, conn_y1 - 2, z_m0 + conn_d + clr, z_m1 + eps);
            // stützen das Spielmodul von hinten (neben dem Fenster)
            for (s = [-1, 1])
                box(s * (win_x + 0.5), s * (cart_w / 2 - 0.5), conn_y1 + 2, module_top - top_t - clr,
                    cart_zc + cart_t / 2 + 0.4, z_m1 + eps);
        }
        // Schraublöcher mit Senkung
        for (p = boss_pos) translate([p[0], p[1], z_m1 - 5]) {
            cylinder(d = 3.4, h = 20);
            translate([0, 0, 5 + cover_t - 1.8]) cylinder(d1 = 3.4, d2 = 6.6, h = 1.8 + eps);
        }
        // Sichtfenster aufs Modul-Etikett
        hull() for (x = [-win_x + 3, win_x - 3], y = [conn_y1 + 6, module_top - top_t - 4])
            translate([x, y, z_m1 - 10]) cylinder(r = 3, h = 20);
        // Lüftungsschlitze (schräg) unten rechts über dem Pico
        for (i = [0 : 5]) translate([12 + i * 4.5, pcb_y0 + 8, z_m1 - 1]) rotate([0, 0, -30])
            hull() for (y = [0, 22]) translate([0, y, 0]) cylinder(d = 2, h = 10);
    }
}

// ---------- Seiten-Einsatz (rechts; links = gespiegelt) ----------
module shim_right() {
    H = sleeve_h - 0.5;
    xw = pocket_w / 2;                  // Wandfläche
    reach = side_st + spring_pre - base_t;
    spring = shim_style == "spring" || (shim_style == "auto" && reach >= leaf_t + 0.8);
    union() {
        // Zunge in der Nut
        translate([xw - eps, 0, pocket_d / 2]) rotate([-90, 0, 0]) linear_extrude(H)
            rotate(-90) dovetail2d(groove_a - 2 * clr, groove_b - 2 * clr, groove_d - clr + eps);
        if (spring) {
            box(xw - base_t, xw, 0, H, clr, pocket_d - clr);
            translate([xw - base_t + eps, 0, 0.8]) mirror([1, 0, 0]) linear_extrude(pocket_d - 1.6) leaf2d(reach, H, leaf_n, leaf_t);
        } else if (side_st > clr) {
            box(xw - side_st + clr / 2, xw, 0, H, clr, pocket_d - clr);
        }
        // Lippe vorne über dem Handyrand
        box(xw - max(side_st, base_t) - shim_lip, xw, lip_bottom + clr, H, -front_t + 0.1, 0);
        box(xw - base_t, xw, lip_bottom + clr, H, -front_t + 0.1, pocket_d - clr);
    }
}
module shim_left() mirror([1, 0, 0]) shim_right();

// ---------- Rücken-Feder (eine von zwei, bei x = +back_groove_x) ----------
module back_shim(x = back_groove_x) {
    H = module_top - top_t - 2;
    w = 14;
    reach = back_st + spring_pre - base_t;
    if (back_st >= base_t + 0.3) {
        union() {
            translate([x, 0, pocket_d - eps]) rotate([-90, 0, 0]) linear_extrude(H)
                rotate(180) dovetail2d(groove_a - 2 * clr, groove_b - 2 * clr, groove_d - clr + eps);
            box(x - w / 2, x + w / 2, 0, H, pocket_d - base_t, pocket_d);
            if (reach >= leaf_t + 0.8)
                multmatrix([[0, 0, 1, x - w / 2 + 1], [0, 1, 0, 0], [-1, 0, 0, pocket_d - base_t + eps], [0, 0, 0, 1]])
                    linear_extrude(w - 2) leaf2d(reach, H, 3, leaf_t);
            else
                box(x - w / 2, x + w / 2, 0, H, pocket_d - back_st + clr, pocket_d);
        }
    } else echo("Kein Rücken-Einsatz nötig (Handy füllt die Tasche aus).");
}

// ---------- Halter für den USB-C-Stecker ----------
module usb_carrier() {
    y_top = 0 + plug_raise;
    difference() {
        box(port_x - carrier_w / 2 + clr, port_x + carrier_w / 2 - clr, y_in0, 0, carrier_z0 + clr, pocket_d - clr);
        // Aussparung für das Steckergehäuse (oben und hinten offen)
        box(port_x - ovm_w / 2 - 0.2, port_x + ovm_w / 2 + 0.2, y_top - ovm_h - 0.2, 5,
            PZ - ovm_front - 0.2, 50);
        // Gewinde-Loch für die Schraube von unten (M3 schneidend)
        translate([port_x, y_in0 - 1, (carrier_z0 + pocket_d) / 2 + 1]) rotate([-90, 0, 0]) cylinder(d = 2.6, h = 5);
    }
}

// ---------- Dummies für die Vorschau ----------
module phone_dummy() color("#2b2d31", 0.95) {
    x0 = -phone_w / 2; r = 6;
    hull() for (x = [x0 + r, -x0 - r], y = [r, phone_l - r]) translate([x, y, 0]) cylinder(r = r, h = phone_t);
}
module screen_dummy() color("#4a7fb5") translate([-phone_w / 2 + 2, 6, -0.05]) cube([phone_w - 4, phone_l - 12, 0.1]);
module cart_dummy() color("#9a9a9a") {
    difference() {
        translate([-cart_w / 2, cart_y0, cart_zc - cart_t / 2]) cube([cart_w, cart_l, cart_t]);
        translate([-cart_w / 2 + 6, cart_y0 + 25, cart_zc + cart_t / 2 - 0.4]) cube([cart_w - 12, 35, 1]);
    }
    color("#e8e2d0") translate([-cart_w / 2 + 6, cart_y0 + 25, cart_zc + cart_t / 2 - 0.5]) cube([cart_w - 12, 35, 0.2]);
}
module pcb_dummy() {
    color("#2e7d32") translate([-pcb_w / 2, pcb_y0, z_m0 + standoff_h]) cube([pcb_w, pcb_h, 1.6]);
    color("#1b5e20") translate([-10.5, pcb_y0 - 1, z_m0 + standoff_h + 1.6 + 2.5]) cube([21, 51, 1]);  // Pico 2
    color("#222") for (i = [0, 1]) translate([14 + i * 10, pcb_y0 + 15, z_m0 + standoff_h + 1.6]) cube([7.6, 20, 4]); // 74HC595
}
module conn_dummy() color("#333") translate([-conn_w / 2, conn_y0, z_m0]) cube([conn_w, conn_h, conn_d]);

// ---------- Farben / Zusammenbau ----------
C_BODY = "#c9c4b8"; C_COVER = "#b9b3a6"; C_SHIM = "#7a4fd6"; C_USB = "#d64f6b";

module assembly(ex = 0, with_cover = true) {
    color(C_BODY) body();
    if (with_cover) color(C_COVER) translate([0, 0, ex * 1.6]) cover();
    color(C_SHIM) { translate([ex * 0.8, 0, 0]) shim_right(); translate([-ex * 0.8, 0, 0]) shim_left(); }
    color(C_SHIM) { back_shim(back_groove_x); back_shim(-back_groove_x); }
    color(C_USB) translate([0, -ex * 0.8, 0]) usb_carrier();
    translate([0, ex * 0.6, -ex * 1.6]) { phone_dummy(); screen_dummy(); }
    translate([0, ex * 1.2, ex * 1.6]) cart_dummy();
    translate([0, 0, ex * 1.2]) { pcb_dummy(); conn_dummy(); }
}

// ---------- Druck-Ausrichtung ----------
module print_body()    translate([0, 0, floor_h]) rotate([90, 0, 0]) body();               // stehend, ohne Stützen
module print_cover()   translate([0, 0, z_m1 + cover_t]) rotate([180, 0, 0]) cover();     // Außenseite unten
module print_shim(l)   translate([0, 0, front_t - 0.1]) if (l) shim_left(); else shim_right();   // Federprofil liegt flach
module print_back()    translate([0, 0, -(back_groove_x - 7)]) rotate([0, -90, 0]) back_shim(back_groove_x);
module print_usb()     translate([0, 0, -y_in0]) rotate([90, 0, 0]) usb_carrier();
module print_slot_test()
    translate([0, 0, -(z_m0 - back_wall)]) intersection() {
        body();
        box(-OW / 2 - 1, OW / 2 + 1, conn_y0 - 4, conn_y1 + 6, z_m0 - back_wall, z_m1);
    }

if (part == "assembly") rotate([90, 0, 0]) assembly(0);
else if (part == "open") rotate([90, 0, 0]) assembly(0, false);
else if (part == "exploded") rotate([90, 0, 0]) assembly(25);
else if (part == "body") print_body();
else if (part == "cover") print_cover();
else if (part == "shim_left") print_shim(true);
else if (part == "shim_right") print_shim(false);
else if (part == "back_shim") print_back();
else if (part == "usb_carrier") print_usb();
else if (part == "slot_test") print_slot_test();
