#!/bin/bash
# Usage: bash pob-mac/build.sh [--version YYYY.M.D.N] [--base previous.sqlite]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
base="$here/../storage/pob-mac"
mkdir -p "$base"
cd "$base"
if [[ ! -d PathOfBuilding-i18n/.git ]]; then
    git clone --depth 1 --branch pob-v0.2.2 https://github.com/mibesr/PathOfBuilding-i18n.git
fi
cd PathOfBuilding-i18n
[[ "$(git rev-parse HEAD)" == 1342ad2a2c0d7002061329cffb6e45440ce55c3b ]] || { echo 'Unexpected i18n revision' >&2; exit 1; }
if [[ ! -f SimpleGraphic/.git ]]; then git submodule update --init --depth 1 SimpleGraphic; fi
[[ "$(git -C SimpleGraphic rev-parse HEAD)" == 6db26bccbcbe6b2d48c72bfc1d21fa93ff29cd88 ]]
if [[ ! -x SimpleGraphic/vcpkg/bootstrap-vcpkg.sh || ! -f SimpleGraphic/libs/luasocket/src/tcp.c ]]; then
    git -C SimpleGraphic submodule update --init --depth 1 --jobs 5
fi
if [[ ! -f PathOfBuilding-PoE2/.git ]]; then
    git submodule update --init --depth 1 PathOfBuilding-PoE2
fi
if [[ "$(git -C PathOfBuilding-PoE2 rev-parse HEAD)" != e149e23ace8f0af29a50b385d0703c28b3b74701 ]]; then
    git -C PathOfBuilding-PoE2 fetch --depth 1 origin refs/tags/v0.28.0:refs/tags/v0.28.0
    git -C PathOfBuilding-PoE2 switch --detach e149e23ace8f0af29a50b385d0703c28b3b74701
fi
apply_local_patch() {
    if git -C "$1" apply --check -R "$2" 2>/dev/null; then return; fi
    git -C "$1" apply --check "$2"
    git -C "$1" apply "$2"
}
apply_local_patch . "$here/i18n-mac.patch"
apply_local_patch SimpleGraphic "$here/retina.patch"
apply_local_patch SimpleGraphic "$here/desktop.patch"
apply_local_patch PathOfBuilding-PoE2 "$here/poe2.patch"
if [[ ! -f ../data30.zip ]]; then
    curl -fL --retry 3 https://github.com/Hsiung-Shao/PobTools-zh/releases/download/data-30/PobTools-DataV2-30.zip -o ../data30.zip
fi
echo '7e1d94df79dd5195a12e5ed496e50c920abf049b911d9be81ba0862464612e3d  ../data30.zip' | shasum -a 256 -c -
export VCPKG_DISABLE_METRICS=1 VCPKG_MAX_CONCURRENCY=7 VCPKG_DEFAULT_BINARY_CACHE="${VCPKG_DEFAULT_BINARY_CACHE:-$PWD/build/vcpkg-cache}"
export PATH="$PWD/build/host/bin:$PATH"
mkdir -p "$VCPKG_DEFAULT_BINARY_CACHE"
command -v pkg-config >/dev/null || { echo 'Install pkgconf first' >&2;exit 1; }
if [[ ! -x SimpleGraphic/vcpkg/vcpkg ]]; then
    SimpleGraphic/vcpkg/bootstrap-vcpkg.sh -disableMetrics
fi
cmake -S . -B build/kakao -G Ninja -DCMAKE_BUILD_TYPE=Release -DPOB_LUA_TREE="$PWD/PathOfBuilding-PoE2" \
    -DPOB_BUNDLE_NAME="Path of Building - PoE2 KR" -DPOB_BUNDLE_ID=local.pob.i18n.poe2.kr \
    -DPOB_APP_SUPPORT_DIR=PathOfBuilding-i18n-PoE2-KR -DCMAKE_OSX_ARCHITECTURES=arm64 \
    -DPOB_MAC_VERSION=0.0.1 -DVCPKG_TARGET_TRIPLET=arm64-osx-pob
cmake --build build/kakao -j 7
cd "$here/.."
bash pob-mac/compile-module.sh
bash pob-mac/install.sh
node pob-mac/pack-db.mjs "$@"
