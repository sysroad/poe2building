#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
base="$PWD/../storage/pob-mac"
repo="$base/PathOfBuilding-i18n"
target="$base/dist"
if [[ ${1:-} == --test ]]; then target="$base/qa"; fi
# Assemble from an empty directory so older web assets and local tests never
# leak into a new signed app. Keep the current bundle until validation passes.
mkdir -p "$target"
stage=$(mktemp -d "$base/assemble.XXXXXX")
name="Path of Building - PoE2 KR.app"
app="$stage/$name"
res="$app/Contents/Resources"
cmake --install "$repo/build/kakao" --prefix "$stage" > "$base/install.log" 2>&1
unzip -oq "$base/data30.zip" 'Data/poe2/ko-KR/*.json' -d "$res"
cp "$repo/LICENSE" "$res/LICENSE-i18n"
cp "$repo/SimpleGraphic/LICENSE" "$res/LICENSE-SimpleGraphic"
cp ../LICENSE "$res/LICENSE-guide"
cp -R ../notices "$res/notices"
cp ../LICENSE "$res/notices/PoE2Builds.txt"
cp ../guide-data/assets/fonts/OFL.txt "$res/notices/Pretendard.txt"
for license in "$repo"/build/kakao/vcpkg_installed/arm64-osx-pob/share/*/copyright; do
    [[ -f "$license" ]] || continue
    cp "$license" "$res/notices/$(basename "$(dirname "$license")").txt"
done
# The desktop release has its own version, separate from the upstream engine.
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString 0.0.1" "$app/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion 0.0.1" "$app/Contents/Info.plist"
node pack-ui.mjs "$res/Guide"
cp guide/guide.lua guide/character.lua guide/editor.lua guide/treecache.lua guide/treeworker.lua "$res/src/i18n/"
if [[ ${1:-} == --test ]]; then
    cat tests/native.lua >> "$res/src/i18n/guide.lua"
    if [[ -L "$target/PoE2-Guide.sqlite" ]]; then unlink "$target/PoE2-Guide.sqlite"; fi
fi
cp "$base/poeguide.dylib" "$app/Contents/MacOS/"
sed -i '' 's/^dofile("entry.lua")$/dofile("entry.lua")\
dofile("i18n\/guide.lua")/' "$res/src/mac_entry.lua"
python3 stage-trees.py "$repo/PathOfBuilding-PoE2" "$res/src" --mac
for lib in "$app"/Contents/MacOS/*.dylib; do
    codesign --force --options runtime --timestamp=none --sign - "$lib"
done
codesign --force --options runtime --timestamp=none --sign - --entitlements "$repo/macos/entitlements.plist" "$app"
codesign --verify --deep --strict "$app"
if [[ -d "$target/$name" ]]; then mv "$target/$name" "$stage/previous.app"; fi
if ! mv "$app" "$target/$name"; then
    if [[ -d "$stage/previous.app" ]]; then mv "$stage/previous.app" "$target/$name"; fi
    exit 1
fi
# Only the superseded build in this invocation's private staging folder remains.
rm -rf "$stage/previous.app"
rmdir "$stage"
