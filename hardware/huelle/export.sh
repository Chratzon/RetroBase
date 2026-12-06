#!/usr/bin/env bash
# Exportiert alle druckbaren Teile als STL und rendert die Vorschaubilder.
# Eigene Maße übergeben, z. B.:  ./export.sh -D phone_w=80.5 -D phone_t=11.8
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p stl bilder
EXTRA=("$@")
for p in body cover shim_left shim_right back_shim usb_carrier slot_test; do
  echo "STL: $p"
  openscad -q -o "stl/$p.stl" -D "part=\"$p\"" "$@" huelle.scad
done
render() { # name kamera teil (weitere -D Parameter werden durchgereicht)
  echo "Bild: $1"
  xvfb-run -a openscad -q -o "bilder/$1.png" --imgsize=1400,1100 --colorscheme=Tomorrow \
    --projection=p --camera="$2" -D "part=\"$3\"" "${EXTRA[@]}" huelle.scad
}

render ansicht_vorne   230,360,170,0,-15,60 assembly
render ansicht_hinten  -240,-340,210,0,-15,60 assembly
render offen_hinten    -150,-330,170,0,-15,45 open
render explosion       -360,-420,270,0,-15,70 exploded
