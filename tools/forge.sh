#!/bin/bash
# Builds the Bloodshot asset forge and runs it. Usage: tools/forge.sh [textures|models|all] [--no-build]
# Needs .work/bloodshot (see tools/setup-bloodshot.sh).
set -euo pipefail
cd "$(dirname "$0")/.."
B=$PWD/.work/bloodshot; OUT=$PWD/.work/forge
export WGPU_HOME=${WGPU_HOME:-$PWD/.work/wgpu-29}
mkdir -p "$OUT" "$B/src/examples/studies/huge"
rsync -a --delete --delete-excluded --exclude film assets/bloodshot/ "$B/src/examples/studies/huge/"
mv -f "$B/src/examples/studies/huge/forge.blood" "$B/src/examples/studies/huge/main.blood"
log=$PWD/.work/forge-build.log
if ! (cd "$B" && ./scripts/bloodshot build huge) >"$log" 2>&1; then head -80 "$log"; exit 1; fi
"$B/target/huge" "$OUT" "${1:-all}"
