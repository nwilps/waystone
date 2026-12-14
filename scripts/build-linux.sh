#!/usr/bin/env bash
# The Linux build, .deb and AppImage, with the AppImage made to run on Wayland and
# on newer systems, and checked (docs/BUILDING.md). `npm run app:build:linux`;
# anything after it goes to `tauri build`.
set -euo pipefail
cd "$(dirname "$0")/.."

scripts/appimage-wayland.sh prepare
# Waystone's own tools folder, src-tauri/target/.tauri/, which prepare has just
# changed: not the ~/.cache/tauri every Tauri app on the machine shares.
tauri build --config '{"bundle":{"useLocalToolsDir":true}}' "$@"

shopt -s nullglob
built=(src-tauri/target/release/bundle/appimage/*.AppImage)
if [ "${#built[@]}" -ne 1 ]; then
    echo "::error::Expected one AppImage in src-tauri/target/release/bundle/appimage/, found ${#built[@]}. Delete the old ones and build again." >&2
    exit 1
fi
scripts/appimage-wayland.sh check "${built[0]}"
