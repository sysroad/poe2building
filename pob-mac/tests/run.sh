#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
base="$PWD/storage/pob-mac"
app="$base/dist/Path of Building - PoE2 KR.app"
root="$app/Contents/Resources"
scripts="$PWD/pob-mac/tests"
jit="$base/PathOfBuilding-i18n/build/kakao/vcpkg_installed/arm64-osx-pob/tools/luajit/luajit"
testdir=$(mktemp -d)
trap 'rm -rf "$testdir"' EXIT
export LUA_PATH="$root/lua/?.lua;$root/lua/?/init.lua;;" LUA_CPATH="$app/Contents/MacOS/?.dylib;;" POB_TEST_DIR="$testdir"
(
    cd "$root/src"
    "$jit" "$scripts/session.lua" </dev/null
    "$jit" "$scripts/loopback.lua"
    "$jit" "$scripts/roundtrip.lua" </dev/null
)
if strings "$app/Contents/MacOS/poeguide.dylib" | grep 'WK TEST'; then echo 'Test binary in production' >&2;exit 1; fi
test ! -e "$root/Guide/starters.json"
codesign --verify --deep --strict "$app"
bash pob-mac/tests/patch.sh
