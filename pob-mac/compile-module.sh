#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
base=../storage/pob-mac
inc="$base/PathOfBuilding-i18n/build/kakao/vcpkg_installed/arm64-osx-pob/include/luajit-2.1"
clang++ -std=c++17 -O2 -arch arm64 -mmacosx-version-min=11.0 -fobjc-arc -dynamiclib -undefined dynamic_lookup -framework Cocoa -framework WebKit -framework QuartzCore -lsqlite3 -lz -I"$inc" "$@" guide/Guide.mm guide/GuideDB.mm -o "$base/poeguide.dylib"
