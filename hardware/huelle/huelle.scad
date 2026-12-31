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
//  Teile:  body       Grundkörper (Tasche + Elektronikfach hinten)
//          cover      Rückdeckel (wird verschraubt)
//          front      Frontblende mit Tasten (wird von oben eingeschoben)
//          spring     Federlippe, 4x drucken (2x seitlich, 2x hinten)
//          caps_pink / caps_lime  farbige Tastenkappen (A/B Pink, Kreuz + Start/Select Limette)
//          slot_test  kleines Teststück: nur der Halter des Modulschachts
//
//  Die Federlippen sind für alle Handys gleich: sie zentrieren das Handy
//  seitlich und drücken es nach vorne gegen die Frontblende. Dadurch
//  haben die Tasten immer denselben Abstand zum Display.
// =====================================================================

/* [Was soll angezeigt / exportiert werden?] */
part = "assembly"; // [assembly, section, open, exploded, body, cover, front, spring, caps_pink, caps_lime, slot_test]

/* [Handy (nur für die Vorschau, die Hülle passt sich selbst an)] */
phone_w = 76.7;
phone_t = 8.2;
phone_l = 158.2;
// USB-C-Buchse: seitlicher Versatz von der Mitte
port_x = 0;

/* [Grundkörper] */
// Innenbreite der Tasche: breitestes Handy (mit Schutzhülle), das passen soll
pocket_w = 86;
// Innentiefe der Tasche: dickstes Handy (mit Schutzhülle), das passen soll
pocket_d = 13.5;
// Wie weit Seitenwände und Frontblende am Handy hochgehen
sleeve_h = 68;
// Wandstärke seitlich (enthält die Aussparung für die Federlippe)
side_wall = 5;
// Wand zwischen Handy und Elektronik (enthält die Aussparungen der Rücken-Federn)
back_wall = 5;
// Rand vor der Frontblende
rim = 1.2;
// Höhe des Bodens unter dem Handy
floor_h = 12;
// Breite der Öffnung im Boden (dort wird das Kabel eingesteckt)
floor_open_w = 56;
round_r = 3;

/* [Federlippen] */
// Wie weit die entspannte Feder in die Tasche ragt
spring_reach = 8;
// Dicke der Federzunge (2.2 für PETG)
spring_t = 2.2;
// Breite der Federlippe
spring_w = 10.5;
// Tiefe der Aussparung, in die sich die Feder flach legt
spring_recess = 3.2;
// x-Position der beiden Rücken-Federn
back_spring_x = 22;

/* [Frontblende und Tasten] */
panel_t = 3.5;
// Abstand Taste <-> Display in Ruhe (Tastenweg)
key_travel = 1.2;
// Hat die Schutzhülle einen erhöhten Rand ums Display? Höhe hier eintragen
case_lip = 0;
// Dicke der Biegegelenke
hinge_t = 0.8;
// Breite der Schlitze um die Tasten
slit = 0.6;
// Höhe der Tastenmitte (Steuerkreuz, A, B, Start) über der Handy-Unterkante
ctrl_y = 45.4;
// Tastenpositionen relativ zur Mitte, von vorne gesehen (+ = rechts), aus dem RetroBase-Layout im Hochformat (Galaxy A54)
dpad_x = -19.3;
dpad_arm = 8.5;
b_x = 15.8;
a_x = 27.1;
ab_d = 8.6;
pill_x = 0.9;
select_dy = 6.7;
pill_w = 10;
pill_h = 4.4;

/* [Elektronik-Fach hinten] */
mod_d = 13;
cover_t = 2.4;
pcb_w = 70;
pcb_h = 50;
pcb_hole_inset = 2.5;
standoff_h = 3;
usb_zone = 20;
// Abstand Platine -> Modulschacht: der Pico ragt oben 5 mm über die Platine, darüber die Pins des Schachts
conn_gap = 12;

/* [Modulschacht (Ersatzteil NACHMESSEN!)] */
conn_w = 64;
conn_d = 10;
conn_h = 12;
cart_insert = 7;
cart_out = 25;

/* [Spielmodul] */
cart_w = 57;
cart_t = 9;
cart_l = 65;
cart_clear = 0.6;

/* [Schrauben] */
// Loch für Gewindeeinsätze M3 (4.0) oder direkt M3 schneidend (2.6)
insert_d = 4.0;
insert_depth = 6;

/* [Hidden] */
$fn = 40;
eps = 0.01;
clr = 0.25;

// ---------- abgeleitete Maße ----------
OW = pocket_w + 2 * side_wall;
floor_t = 1.6;
top_t = 2.4;
panel_groove = 1.5;
z_front = -panel_t - 0.2 - rim;
z_m0 = pocket_d + back_wall;
z_m1 = z_m0 + mod_d;
y_in0 = -floor_h + floor_t;
pcb_y0 = y_in0 + usb_zone;
pcb_y1 = pcb_y0 + pcb_h;
conn_y0 = pcb_y1 + conn_gap;
conn_y1 = conn_y0 + conn_h;
cart_zc = z_m0 + conn_d / 2;
cart_y0 = conn_y1 - cart_insert;
module_top = cart_y0 + cart_l - cart_out;
spring_h = sleeve_h - 0.5;
spring_block = 12;
spring_stop = spring_h - spring_block;      // Unterkante Halteblock
boss_d = 7.5;
boss_x = pocket_w / 2 - boss_d / 2 + 0.5;
boss_pos = [
    [-boss_x, y_in0 + boss_d / 2 - 0.5], [boss_x, y_in0 + boss_d / 2 - 0.5],
    [-boss_x, (pcb_y1 + conn_y0) / 2 + 2], [boss_x, (pcb_y1 + conn_y0) / 2 + 2],
    [-boss_x, module_top - top_t - boss_d / 2 + 0.5], [boss_x, module_top - top_t - boss_d / 2 + 0.5]
];
pcb_holes = [for (sx = [-1, 1], sy = [0, 1])
    [sx * (pcb_w / 2 - pcb_hole_inset), sy == 0 ? pcb_y0 + pcb_hole_inset : pcb_y1 - pcb_hole_inset]];
panel_screws = [[-(pocket_w / 2 - 4), -floor_h / 2], [pocket_w / 2 - 4, -floor_h / 2]];

echo(str("Passt für Handys von ", pocket_w - 2 * spring_reach, " bis ", pocket_w - 1, " mm Breite und ",
         pocket_d - spring_reach, " bis ", pocket_d - 0.5, " mm Dicke (jeweils inkl. Schutzhülle)"));
echo(str("Gesamtmaße: B ", OW, " x H ", module_top + floor_h, " x T ", z_m1 + cover_t - z_front, " mm"));

// ---------- Helfer ----------
module box(x0, x1, y0, y1, z0, z1)
    translate([min(x0, x1), min(y0, y1), min(z0, z1)]) cube([abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)]);

module rbox(x0, x1, y0, y1, z0, z1, r) {
    hull() for (x = [x0 + r, x1 - r], z = [z0 + r, z1 - r]) {
        translate([x, y0, z]) rotate([-90, 0, 0]) cylinder(r = r, h = eps);
        translate([x, y1 - r, z]) sphere(r);
    }
}

// Schwalbenschwanz (2D): Öffnung a an der Fläche, Breite b in Tiefe d (+y)
module dovetail2d(a, b, d) { polygon([[-a / 2, 0], [a / 2, 0], [b / 2, d], [-b / 2, d]]); }

// ---------- Außenformen ----------
module shell_sleeve() rbox(-OW / 2, OW / 2, -floor_h, sleeve_h, z_front, z_m0, round_r);
module shell_module() rbox(-OW / 2, OW / 2, -floor_h, module_top, pocket_d, z_m1 + cover_t, round_r);

// Aussparung einer Federlippe, in die Wand hinein (+y im Profil):
// oben Schwalbenschwanz für den Halteblock, darunter schmaler (Anschlag)
module spring_slot(len_top) {
    // unterer Teil: Platz zum Flachlegen der Federzunge
    translate([0, spring_stop + eps, 0]) rotate([90, 0, 0]) linear_extrude(spring_stop + 1)
        translate([-(spring_w - 0.5) / 2, 0]) square([spring_w - 0.5, spring_recess + clr]);
    // oberer Teil: Schwalbenschwanz
    translate([0, spring_stop, 0]) rotate([-90, 0, 0]) linear_extrude(len_top)
        mirror([0, 1, 0]) dovetail2d(spring_w + 2 * clr, spring_w + 2 + 2 * clr, spring_recess + clr);
}

// ---------- Grundkörper ----------
module body_raw() {
    difference() {
        union() {
            difference() {
                union() { shell_sleeve(); shell_module(); }
                // Handy-Tasche
                box(-pocket_w / 2, pocket_w / 2, 0, 500, 0, pocket_d);
                // Schlitz für die Frontblende (seitlich in den Wänden geführt)
                box(-pocket_w / 2 - panel_groove - clr, pocket_w / 2 + panel_groove + clr, -500, 500, -panel_t - 0.2, 0);
                // vorne offen, nur ein schmaler Rahmen hält die Blende
                box(-pocket_w / 2, pocket_w / 2, -500, 500, -50, -panel_t);
                // Öffnung im Boden: hier wird das Kabel von unten eingesteckt
                box(port_x - floor_open_w / 2, port_x + floor_open_w / 2, -500, 1, -1, pocket_d);
                // Elektronikfach
                box(-pocket_w / 2, pocket_w / 2, y_in0, module_top - top_t, z_m0, 500);
                // Aussparungen für die seitlichen Federlippen
                for (s = [-1, 1]) translate([s * pocket_w / 2, 0, pocket_d / 2])
                    multmatrix([[0, 0, s, 0], [0, 1, 0, 0], [1, 0, 0, 0], [0, 0, 0, 1]]) spring_slot(100);
                // Aussparungen für die Rücken-Federn (oben offen bis zur Oberkante)
                for (s = [-1, 1]) translate([s * back_spring_x, 0, pocket_d])
                    spring_slot(module_top + 10);
                // Kabeldurchführung vom Elektronikfach in die Bodenöffnung
                box(port_x - 7, port_x + 7, y_in0, -2, pocket_d - 1, z_m0 + 1);
                // Öffnung oben für das Spielmodul
                box(-cart_w / 2 - cart_clear, cart_w / 2 + cart_clear, module_top - top_t - 1, module_top + 1,
                    cart_zc - cart_t / 2 - cart_clear, cart_zc + cart_t / 2 + cart_clear);
            }
            for (p = boss_pos) translate([p[0], p[1], z_m0 - eps]) cylinder(d = boss_d, h = mod_d + eps);
            for (p = pcb_holes) translate([p[0], p[1], z_m0 - eps]) cylinder(d = 5, h = standoff_h + eps);
            for (s = [-1, 1])
                box(s * (cart_w / 2 + cart_clear), s * (cart_w / 2 + cart_clear + 2), conn_y1, module_top - top_t + eps,
                    z_m0 - eps, z_m1);
            for (s = [-1, 1]) {
                xa = s * (conn_w / 2 + clr); xb = s * (conn_w / 2 + clr + 3); xc = s * (conn_w / 2 - 3);
                box(xa, xb, conn_y0 - 2, conn_y1 + 1.5, z_m0 - eps, z_m0 + conn_d);
                box(xc, xb, conn_y0 - 2, conn_y0, z_m0 - eps, z_m0 + conn_d);
                box(xc, xb, conn_y1 + clr, conn_y1 + 1.5 + clr, z_m0 - eps, z_m0 + conn_d);
            }
        }
        for (p = boss_pos) translate([p[0], p[1], z_m1 - insert_depth]) cylinder(d = insert_d, h = insert_depth + 1);
        for (p = pcb_holes) translate([p[0], p[1], z_m0 - 1.5]) cylinder(d = 2.2, h = standoff_h + 2);
        // Gewindeeinsätze für die Frontblende (von vorne in den Boden)
        for (p = panel_screws) translate([p[0], p[1], -eps]) cylinder(d = insert_d, h = insert_depth);
    }
}
module body() intersection() { body_raw(); box(-500, 500, -500, 500, -500, z_m1); }

// ---------- Rückdeckel ----------
module cover() {
    win_x = cart_w / 2 - 5;
    difference() {
        union() {
            intersection() { shell_module(); box(-500, 500, -500, 500, z_m1, 500); }
            difference() {
                box(-pocket_w / 2 + clr, pocket_w / 2 - clr, y_in0 + clr, module_top - top_t - clr, z_m1 - 2, z_m1 + eps);
                box(-pocket_w / 2 + 1.8, pocket_w / 2 - 1.8, y_in0 + 1.8, module_top - top_t - 1.8, z_m1 - 3, z_m1 + 1);
                for (p = boss_pos) translate([p[0], p[1], z_m1 - 3]) cylinder(d = boss_d + 1, h = 4);
                box(port_x - 8, port_x + 8, y_in0, y_in0 + 3, z_m1 - 3, z_m1 + 1);
                for (s = [-1, 1]) box(s * (cart_w / 2), s * (cart_w / 2 + 3), conn_y1 - 1, 500, z_m1 - 3, z_m1 + 1);
            }
            box(-conn_w / 2 + 4, conn_w / 2 - 4, conn_y0 + 2, conn_y1 - 2, z_m0 + conn_d + clr, z_m1 + eps);
            for (s = [-1, 1])
                box(s * (win_x + 0.5), s * (cart_w / 2 - 0.5), conn_y1 + 2, module_top - top_t - clr,
                    cart_zc + cart_t / 2 + 0.4, z_m1 + eps);
        }
        for (p = boss_pos) translate([p[0], p[1], z_m1 - 5]) {
            cylinder(d = 3.4, h = 20);
            translate([0, 0, 5 + cover_t - 1.8]) cylinder(d1 = 3.4, d2 = 6.6, h = 1.8 + eps);
        }
        hull() for (x = [-win_x + 3, win_x - 3], y = [conn_y1 + 6, module_top - top_t - 4])
            translate([x, y, z_m1 - 10]) cylinder(r = 3, h = 20);
        for (i = [0 : 5]) translate([12 + i * 4.5, pcb_y0 + 8, z_m1 - 1]) rotate([0, 0, -30])
            hull() for (y = [0, 22]) translate([0, y, 0]) cylinder(d = 2, h = 10);
    }
}

// ---------- Federlippe (universell, 4x) ----------
// Lokale Lage: x = in die Tasche hinein (+) bzw. in die Wand (-), y = Höhe,
// z = quer. Oben ein Halteblock (Schwalbenschwanz), darunter eine schräge
// Federzunge, die sich beim Einschieben des Handys flach in die Aussparung legt.
module spring_local() {
    rb = spring_recess - clr;
    // Halteblock
    translate([0, spring_stop + clr, 0]) rotate([-90, 0, 0]) linear_extrude(spring_block - clr)
        polygon([[0, -spring_w / 2], [0, spring_w / 2], [-rb, spring_w / 2 + rb / (spring_recess + clr)],
                 [-rb, -spring_w / 2 - rb / (spring_recess + clr)]]);
    // Federzunge
    translate([0, 0, -(spring_w - 1) / 2]) linear_extrude(spring_w - 1) {
        hull() {
            translate([-rb + spring_t / 2, spring_stop + 2]) circle(d = spring_t);
            translate([-rb + spring_t / 2, spring_stop - 2]) circle(d = spring_t);
            translate([spring_reach - spring_t / 2, 3]) circle(d = spring_t);
        }
        polygon([[-rb, spring_stop + clr], [0, spring_stop + clr], [-rb, spring_stop - 5]]);
    }
}
// Einbaulage seitlich (s = ±1) bzw. hinten (bei x)
module spring_side(s) translate([s * pocket_w / 2, 0, pocket_d / 2])
    multmatrix([[-s, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]) spring_local();
module spring_back(x) translate([x, 0, pocket_d])
    multmatrix([[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 0, 1]]) spring_local();

// ---------- Frontblende mit Tasten ----------
// Alle Tasten hängen federnd an der Blende (ein Druckteil, keine Stützen):
// A, B, Start, Select an einer dünnen Gelenkzunge; das Steuerkreuz kippt
// über einen Zapfen in der Mitte und hängt an vier diagonalen Stegen.
key_back = -key_travel + case_lip;      // Rückseite der Tasten (z)

function key_e(shape) = shape[0] == "circle" ? shape[1] / 2 : shape[1] / 2;
module key_cap2d(shape) {
    if (shape[0] == "circle") circle(d = shape[1]);
    else hull() for (y = [-1, 1] * (shape[2] / 2 - shape[1] / 2)) translate([0, y]) circle(d = shape[1]);
}
tongue_len = 2.5; hinge_len = 3; hinge_w = 4;
module key_body2d(shape) { key_cap2d(shape); translate([0, -hinge_w / 2]) square([key_e(shape) + tongue_len, hinge_w]); }
module key_hinge2d(shape) translate([key_e(shape) + tongue_len, -hinge_w / 2]) square([hinge_len, hinge_w]);
module key_slit2d(shape) {
    difference() {
        offset(r = slit) union() { key_body2d(shape); key_hinge2d(shape); }
        key_body2d(shape); key_hinge2d(shape);
        translate([key_e(shape) + tongue_len + hinge_len, -50]) square(100);
    }
}
// Steuerkreuz
dp_aw = 8; dp_R = dpad_arm + dp_aw / 2 + 0.3; dp_c = 11; dp_beam = 1.6;
module dpad2d() for (a = [0, 90]) rotate(a) square([2 * dp_R, dp_aw], center = true);
module dpad_beams2d() for (a = [45, 135, 225, 315]) rotate(a) translate([0, -dp_beam / 2]) square([dp_c * 1.414 + 2, dp_beam]);
module dpad_full2d() {
    m = dp_aw / 2 + slit; sq = dp_c - m;
    offset(r = slit) dpad2d();
    for (sx = [-1, 1], sy = [-1, 1]) translate([sx * (m + sq / 2), sy * (m + sq / 2)])
        offset(r = 1) offset(delta = -1) square(sq, center = true);
}
module dpad_hole2d() difference() { dpad_full2d(); dpad2d(); dpad_beams2d(); }

// Von vorne gesehen zeigt +X nach links, deshalb wird die App-Position gespiegelt (-x).
// Tasten: [x, y, Gelenk-Richtung, Form, Text, Text-Position]
keys = [
    [-a_x, 0, -90, ["circle", ab_d], "A", [0, ab_d / 2 + 3]],
    [-b_x, 0, -90, ["circle", ab_d], "B", [0, ab_d / 2 + 3]],
    [-pill_x, select_dy, 90, ["rect", pill_h, pill_w], "SELECT", [0, pill_h / 2 + tongue_len + hinge_len + 2.8]],
    [-pill_x, 0, -90, ["rect", pill_h, pill_w], "START", [0, -(pill_h / 2 + tongue_len + hinge_len + 2.8)]],
];
module at_key(k) translate([k[0], ctrl_y + k[1]]) rotate(k[2]) children();

module front_panel() {
    xw = pocket_w / 2 + panel_groove - 0.1;
    difference() {
        union() {
            box(-xw, xw, -floor_h + 0.2, sleeve_h - 0.3, -panel_t, 0);
            if (key_back > 0) {   // Schutzhülle mit Rand: Tasten nach hinten verlängern
                for (k = keys) linear_extrude(key_back) at_key(k) key_cap2d(k[3]);
                translate([-dpad_x, ctrl_y]) linear_extrude(key_back)
                    for (a = [0 : 90 : 270]) rotate(a) translate([dpad_arm, 0]) square(dp_aw - 1, center = true);
            }
        }
        // Zungen-Tasten: Schlitz, dünnes Gelenk, Rückseite zurückgesetzt
        for (k = keys) {
            translate([0, 0, -10]) linear_extrude(20) at_key(k) key_slit2d(k[3]);
            translate([0, 0, -panel_t + hinge_t]) linear_extrude(10) at_key(k) key_hinge2d(k[3]);
            if (key_back < 0) translate([0, 0, key_back]) linear_extrude(10) at_key(k) key_body2d(k[3]);
        }
        // Steuerkreuz
        translate([-dpad_x, ctrl_y, 0]) {
            translate([0, 0, -10]) linear_extrude(20) dpad_hole2d();
            translate([0, 0, -panel_t + hinge_t]) linear_extrude(10)
                difference() { intersection() { dpad_beams2d(); dpad_full2d(); } dpad2d(); }
            if (key_back < 0) translate([0, 0, key_back]) linear_extrude(10) dpad2d();
        }
        // Löcher für die M2-Schrauben der Tastenkappen (leiten den Finger nach hinten)
        for (p = screw_pos()) translate([p[0], p[1], -10]) cylinder(d = 1.8, h = 20, $fn = 16);
        // Beschriftung (0.6 mm tief, von vorne lesbar)
        for (k = keys) translate([k[0] + k[5][0], ctrl_y + k[1] + k[5][1], -panel_t - eps])
            linear_extrude(0.6) mirror([1, 0, 0])
                text(k[4], size = len(k[4]) > 1 ? 2.2 : 3.2, font = "Liberation Sans:style=Bold",
                     halign = "center", valign = "center");
        // Schrauben unten (M3 Senkkopf)
        for (p = panel_screws) translate([p[0], p[1], -panel_t - eps]) {
            cylinder(d = 3.4, h = 10);
            cylinder(d1 = 6.6, d2 = 3.4, h = 1.8);
        }
        // Griffmulde oben zum Herausziehen
        translate([0, sleeve_h - 0.3, -panel_t - eps]) scale([1, 0.5, 1]) cylinder(d = 16, h = 1);
    }
    // Kippzapfen in der Mitte des Steuerkreuzes (berührt das Display, nicht leitend)
    translate([-dpad_x, ctrl_y, key_back - eps]) cylinder(d1 = 3, d2 = 2, h = case_lip - key_back + eps);
}

// ---------- Tastenkappen (farbig, werden aufgeschraubt) ----------
// Jede Kappe wird mit einer Senkkopfschraube M2 x 5 (Edelstahl) auf ihre Taste
// geschraubt. Der Schraubenkopf ist die Kontaktfläche für den Daumen, das
// Schraubenende sitzt bündig auf der Tastenrückseite und berührt dort ein Stück
// Kupferband, das auf dem Display aufliegt, wenn die Taste gedrückt wird.
cap_h = 5 - (panel_t - key_travel + case_lip);   // Kappe + Taste = 5 mm (Schraubenlänge)
// Schraubenpositionen (Mitte jeder Taste, beim Steuerkreuz Mitte jedes Arms)
function screw_pos() = concat(
    [for (k = keys) [k[0], ctrl_y + k[1]]],
    [for (a = [0 : 90 : 270]) [-dpad_x + dpad_arm * cos(a), ctrl_y + dpad_arm * sin(a)]]);
// Farben der Kappen: A/B Pink, Steuerkreuz und Start/Select Limette
C_PINK = "#ff3d7f"; C_LIME = "#d4f25a";
key_color = ["pink", "pink", "lime", "lime"];   // in der Reihenfolge von keys
dpad_color = "lime";

// eine Kappe: 2D-Form, Höhe, Schraubenlöcher (lokal), Unterseite bei z = 0
module cap_solid(h) {
    linear_extrude(h - 0.6) children();
    for (i = [1 : 3]) translate([0, 0, h - 0.6 + (i - 1) * 0.2]) linear_extrude(0.2) offset(delta = -0.2 * i) children();
}
module cap_screw_hole(h) {
    translate([0, 0, -1]) cylinder(d = 2.3, h = h + 2, $fn = 16);
    translate([0, 0, h - 1.2]) cylinder(d1 = 2.3, d2 = 4.2, h = 1.2 + eps, $fn = 24);
}
module key_cap(k) difference() {
    cap_solid(cap_h) rotate(k[2]) offset(delta = -0.3) key_cap2d(k[3]);
    cap_screw_hole(cap_h);
}
module dpad_cap() difference() {
    cap_solid(cap_h) offset(r = 0.8) offset(delta = -1.1) dpad2d();
    for (a = [0 : 90 : 270]) rotate(a) translate([dpad_arm, 0, 0]) cap_screw_hole(cap_h);
}
// in Einbaulage (auf der Vorderseite der Blende), nur eine Farbe oder alle
module caps_mounted(col = "all") {
    for (i = [0 : len(keys) - 1]) if (col == "all" || col == key_color[i])
        color(key_color[i] == "pink" ? C_PINK : C_LIME)
            translate([keys[i][0], ctrl_y + keys[i][1], -panel_t]) mirror([0, 0, 1]) key_cap(keys[i]);
    if (col == "all" || col == dpad_color)
        color(dpad_color == "pink" ? C_PINK : C_LIME)
            translate([-dpad_x, ctrl_y, -panel_t]) mirror([0, 0, 1]) dpad_cap();
}
// Drucklage: Unterseite auf dem Druckbett, je Farbe eine Datei
module print_caps(col) {
    idx = [for (i = [0 : len(keys) - 1]) if (key_color[i] == col) i];
    for (j = [0 : len(idx) - 1]) if (len(idx) > 0) translate([j * 14, 0, 0]) key_cap(keys[idx[j]]);
    if (dpad_color == col) translate([-22, 0, 0]) dpad_cap();
}

// ---------- Dummies für die Vorschau ----------
module phone_dummy() {
    color("#26282d") {
        x0 = -phone_w / 2; r = 7;
        hull() for (x = [x0 + r, -x0 - r], y = [r, phone_l - r]) translate([x, y, 0.4]) cylinder(r = r, h = phone_t - 0.4);
        hull() for (x = [x0 + r, -x0 - r], y = [r, phone_l - r]) translate([x, y, 0]) cylinder(r = r - 0.4, h = 1);
    }
    color("#0b0c10") translate([-phone_w / 2 + 1.5, 5.5, -0.02]) cube([phone_w - 3, phone_l - 10, 0.05]);
    color("#d4f25a") translate([-31.9, 84, -0.05]) cube([63.8, 57.4, 0.05]);
    color("#6f8f1f") translate([-12, 100, -0.07]) cube([24, 20, 0.05]);
}
module cable_dummy() color("#222") {
    // gewinkelter USB-C-Stecker steckt von unten im Handy, Kabel läuft nach hinten ins Fach
    translate([port_x - 6, -7, phone_t / 2 - 3]) cube([12, 7, 12]);
    translate([port_x - 4.2, -0.5, phone_t / 2 - 1.3]) cube([8.4, 1, 2.6]);
    hull() { translate([port_x, -4, phone_t / 2 + 8]) sphere(d = 4); translate([port_x, -5, z_m0 + 3]) sphere(d = 4); }
    hull() { translate([port_x, -5, z_m0 + 3]) sphere(d = 4); translate([port_x, -5, z_m0 + 7]) sphere(d = 4); }
}
module cart_dummy() {
    color("#9a9a9a") difference() {
        translate([-cart_w / 2, cart_y0, cart_zc - cart_t / 2]) cube([cart_w, cart_l, cart_t]);
        translate([-cart_w / 2 + 6, cart_y0 + 25, cart_zc + cart_t / 2 - 0.4]) cube([cart_w - 12, 35, 1]);
    }
    color("#e8e2d0") translate([-cart_w / 2 + 6, cart_y0 + 25, cart_zc + cart_t / 2 - 0.5]) cube([cart_w - 12, 35, 0.2]);
}
module pcb_dummy() {
    color("#2e7d32") translate([-pcb_w / 2, pcb_y0, z_m0 + standoff_h]) cube([pcb_w, pcb_h, 1.6]);
    color("#1b5e20") translate([-10.5, pcb_y1 + 5 - 51, z_m0 + standoff_h + 1.6 + 2.5]) cube([21, 51, 1]);   // Pico 2, ragt oben 5 mm über
    color("#222") for (i = [0, 1]) translate([14 + i * 10, pcb_y0 + 15, z_m0 + standoff_h + 1.6]) cube([7.6, 20, 4]);
}
module conn_dummy() color("#333") translate([-conn_w / 2, conn_y0, z_m0]) cube([conn_w, conn_h, conn_d]);
module copper_dummy() color("#c87533") translate([0, 0, -panel_t - 0.06]) linear_extrude(0.05) {
    for (k = keys) at_key(k) offset(delta = -0.6) key_cap2d(k[3]);
    translate([-dpad_x, ctrl_y]) offset(delta = -0.8) dpad2d();
}

// ---------- Zusammenbau ----------
// Markenfarben MoReDock: Tinte (Schwarz), Limette, Pink
// Gehäuse komplett Schwarz, nur die Tastenkappen in Limette und Pink
C_BODY = "#17131f"; C_COVER = "#1d1826"; C_FRONT = "#211c2b"; C_SPRING = "#2a2436";

// Schnitt für die Vorschau: alles oberhalb von cut_y weglassen (0 = kein Schnitt)
cut_y = 0;
module cut() if (cut_y > 0) intersection() { children(); box(-500, 500, -500, cut_y, -500, 500); } else children();

module assembly(ex = 0, with_cover = true) {
    color(C_BODY) cut() body();
    if (with_cover) color(C_COVER) translate([0, 0, ex * 1.6]) cut() cover();
    translate([0, ex * 0.3, -ex * 2.4]) { color(C_FRONT) cut() front_panel(); translate([0, 0, -ex * 0.6]) cut() caps_mounted(); }
    color(C_SPRING) cut() {
        for (s = [-1, 1]) translate([s * ex * 0.8, ex * 1.2, 0]) spring_side(s);
        for (s = [-1, 1]) translate([0, ex * 1.2, 0]) spring_back(s * back_spring_x);
    }
    translate([0, ex * 3.2, -ex * 1.2]) cut() phone_dummy();
    if (ex == 0) cut() cable_dummy();
    translate([0, ex * 1.2, ex * 1.6]) cut() cart_dummy();
    translate([0, 0, ex * 1.0]) cut() { pcb_dummy(); conn_dummy(); }
}

// ---------- Druck-Ausrichtung ----------
module print_body()   translate([0, 0, floor_h]) rotate([90, 0, 0]) body();             // stehend
module print_cover()  translate([0, 0, z_m1 + cover_t]) rotate([180, 0, 0]) cover();   // Außenseite unten
module print_front()  translate([0, 0, panel_t]) front_panel();                         // Vorderseite unten
module print_spring() translate([0, 0, spring_w / 2 + (spring_recess - clr) / (spring_recess + clr)]) spring_local();                // Federprofil liegt flach
module print_slot_test()
    translate([0, 0, -(z_m0 - back_wall)]) intersection() {
        body();
        box(-OW / 2 - 1, OW / 2 + 1, conn_y0 - 4, conn_y1 + 6, z_m0 - back_wall, z_m1);
    }

if (part == "assembly") rotate([90, 0, 0]) assembly(0);
else if (part == "section") rotate([90, 0, 0]) assembly(0);
else if (part == "open") rotate([90, 0, 0]) assembly(0, false);
else if (part == "exploded") rotate([90, 0, 0]) assembly(25);
else if (part == "body") print_body();
else if (part == "cover") print_cover();
else if (part == "front") print_front();
else if (part == "spring") print_spring();
else if (part == "slot_test") print_slot_test();
else if (part == "caps_pink") print_caps("pink");
else if (part == "caps_lime") print_caps("lime");
