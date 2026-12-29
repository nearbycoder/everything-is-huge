#!/bin/bash
# Fetches the exact Bloodshot, Blood 0.0.23 and wgpu-native that the models were made with, into .work/. Linux x86_64.
# Only people changing models, textures or films need this. The game itself builds from assets/built/.
set -euo pipefail
cd "$(dirname "$0")/.."
commit=3688d04aaba64108dd1f66d80686ace3171840c2
wgpu=v29.0.1.1 sum=95a4d90c071005a98d03eab348beaa6b07e16eb00d1dcdb9f8348f75eb97ec5a
mkdir -p .work
if [ ! -d .work/bloodshot/.git ]; then git clone --filter=blob:none https://github.com/anomalyco/bloodshot .work/bloodshot; fi
git -C .work/bloodshot checkout --quiet "$commit"
(cd .work/bloodshot && ./scripts/install-toolchain.sh)
if [ ! -f .work/wgpu-29/include/webgpu/webgpu.h ]; then
  zip=$(mktemp); trap 'rm -f "$zip"' EXIT
  curl -fsSL --proto '=https' --retry 3 -o "$zip" "https://github.com/gfx-rs/wgpu-native/releases/download/$wgpu/wgpu-linux-x86_64-release.zip"
  echo "$sum  $zip" | sha256sum -c --quiet
  mkdir -p .work/wgpu-29; unzip -q -o "$zip" -d .work/wgpu-29
fi
echo "Ready. Now: tools/forge.sh all && node tools/keep.mjs"
