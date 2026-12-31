#!/usr/bin/env bash
# Exportiert alle druckbaren Teile als STL und rendert die Vorschaubilder
# nach ./stl und ./bilder (beides steht in .gitignore).
# Eigene Werte übergeben, z. B.:  ./export.sh -D case_lip=0.8
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p stl bilder
EXTRA=("$@")
for p in body cover front spring caps_pink caps_lime slot_test; do
  echo "STL: $p"
  openscad -q -o "stl/$p.stl" -D "part=\"$p\"" "${EXTRA[@]}" huelle.scad
done
render() { # name kamera teil [projektion]
  echo "Bild: $1"
  xvfb-run -a openscad -q -o "bilder/$1.png" --imgsize=1400,1100 --colorscheme=Tomorrow \
    --projection="${4:-p}" --camera="$2" -D "part=\"$3\"" "${EXTRA[@]}" huelle.scad
}
render 1_vorne_schraeg   200,330,190,0,0,60 assembly
render 2_vorne_tasten    0,400,40,0,0,40 assembly o
render 3_hinten_schraeg  -240,-340,210,0,-15,60 assembly
render 4_hinten_offen    -150,-330,170,0,-15,45 open
EXTRA+=(-D cut_y=30); render 5_federn_schnitt 0,-60,330,0,-12,0 section; unset 'EXTRA[-1]'; unset 'EXTRA[-1]'
render 6_unten_kabel     30,70,-300,0,-5,0 assembly
render 7_explosion       -330,330,260,0,-10,70 exploded
