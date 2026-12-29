#!/bin/bash
# Path traces the opening shot from the game's own models with Bloodshot.
# Usage: tools/film.sh build | still <frame> <WxH> <samples> <outdir> | film <out.mp4> [extra flags]
set -euo pipefail
cd "$(dirname "$0")/.."
B=$PWD/.work/bloodshot; D=$B/src/examples/studies/hugefilm
export WGPU_HOME=${WGPU_HOME:-$PWD/.work/wgpu-29}
build() {
  mkdir -p "$D"
  rsync -a --delete --exclude film --exclude forge.blood assets/bloodshot/ "$D/"
  cp assets/bloodshot/film/opening.blood "$D/main.blood"
  sed -i 's/^namespace bloodshot\.huge$/namespace bloodshot.hugefilm/' "$D"/*.blood
  (cd "$B" && ./scripts/bloodshot build hugefilm)
}
case "${1:-build}" in
  build) build ;;
  still) BLOODSHOT_SPP=$4 "$B/target/hugefilm" --size "$3" --scale 1 --stills "$5" --at "$2" ;;
  film) out=$2; shift 2; (cd "$B" && ./scripts/bloodshot render hugefilm "$out" "$@") ;;
esac
