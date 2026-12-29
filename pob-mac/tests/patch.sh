#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
node pob-mac/tests/patch.mjs "$stage" storage/pob-mac/dist/PoE2-Guide.sqlite
clang++ -std=c++17 -fobjc-arc -framework Foundation -lsqlite3 pob-mac/tests/db.mm pob-mac/guide/GuideDB.mm -o "$stage/db-test"
"$stage/db-test" "$stage"
clang++ -std=c++17 -fobjc-arc -framework Foundation -lsqlite3 -lz pob-mac/tests/library.mm pob-mac/guide/GuideDB.mm -o "$stage/library-test"
"$stage/library-test" "$stage"
