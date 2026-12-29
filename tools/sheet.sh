#!/bin/bash
# A contact sheet of models: tools/sheet.sh out size yaw columns name...   (names may end in *)
cd "$(dirname "$0")/.."; node tools/look.mjs sheet "$@" | grep -iv "404\|^engine" ; ffmpeg -v error -y -i ".work/shots/$1.webp" ".work/shots/$1.png"
