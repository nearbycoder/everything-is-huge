#!/bin/sh
# Installs the Blood toolchain named in workspace.blood into ~/.blood, the way https://blood-lang.org
# says to, with every downloaded byte checked against a hash written here. To move to another version,
# change workspace.blood and the four values below.
set -eu

version=0.0.25
# tools/install/install.sh at the commit tagged v0.0.25
commit=427981f4d5a53da52eaa1f70b75170bd23c2de46
installer=274a4dcb8b763c0f565110f77aa764f26b1d46dd071cbed569ecf195ede8adb3
case "$(uname -sm)" in
  "Linux x86_64") host=linux-x86_64 archive=0c5e90877eda2a174500dbe02f37b35b0c5e771a7e60919b3eb42cb517fd7e84 ;;
  "Linux aarch64") host=linux-arm64 archive=68a0dd09f4386ee8a39c4120857e015fc94afa1830ca98341bb7a0fb294b2249 ;;
  "Darwin arm64") host=macos-arm64 archive=d480f13c805a11a829297fd5dcc9cb0cef71fbcbbacae87725dd3edaabdbe566 ;;
  *) echo "Blood has no toolchain for $(uname -sm)" >&2; exit 1 ;;
esac

grep -q "toolchain: \"$version\"" "$(dirname "$0")/../workspace.blood" || {
  echo "workspace.blood asks for another version than $version, which this script installs" >&2
  exit 1
}
root=${BLOOD_HOME:-$HOME/.blood}
if [ -x "$root/toolchains/v$version/blood" ]; then
  echo "Blood $version is already here"
  exit 0
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fetch() { curl -fsSL --proto '=https' --tlsv1.2 --retry 3 --max-time 600 -o "$work/$1" "$2"; }
sum() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }
check() {
  [ "$(sum "$work/$1")" = "$2" ] || { echo "$1 is not the file it should be" >&2; exit 1; }
}

name=blood-$version-$host.tar.gz
fetch install.sh "https://raw.githubusercontent.com/anomalyco/blood/$commit/tools/install/install.sh"
check install.sh "$installer"
fetch "$name" "https://github.com/anomalyco/blood/releases/download/v$version/$name"
check "$name" "$archive"
echo "$archive  $name" > "$work/SHA256SUMS.txt"
sh "$work/install.sh" --version "$version" --root "$root" --archive "$work/$name" --checksums "$work/SHA256SUMS.txt"
