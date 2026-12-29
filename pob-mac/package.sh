#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
base="$PWD/storage/pob-mac"
dist="$base/dist"
dmg="$dist/PoE2-Builds-0.0.1-arm64.dmg"
bash "$base/PathOfBuilding-i18n/macos/make-dmg.sh" "$dist/Path of Building - PoE2 KR.app" "$dmg"
hdiutil verify "$dmg"
node --input-type=module - "$dmg" <<'NODE'
import {readFileSync,statSync,writeFileSync} from 'node:fs';
import {dirname,basename,join} from 'node:path';
import {createHash} from 'node:crypto';
const dmg=process.argv[2],dir=dirname(dmg);
const path=join(dir,'updates.json'), m=JSON.parse(readFileSync(path));
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
m.app={file:basename(dmg),size:statSync(dmg).size,sha256:hash(dmg)};
if(!m.app.file.includes(m.appVersion))throw Error('Inconsistent app version');
const rows=[[m.app,''],[m.full,''],...m.patches.map(p=>[p,''])];
for(const [record,prefix] of rows){
  const file=join(dir,prefix+record.file);
  if(statSync(file).size!==record.size||hash(file)!==record.sha256)throw Error(file);
}
writeFileSync(path,JSON.stringify(m,null,2)+'\n');
writeFileSync(join(dir,'SHA256SUMS'),rows.map(([r,p])=>r.sha256+'  '+p+r.file+'\n').join('')+hash(path)+'  updates.json\n');
console.log('Verified '+rows.length+' release assets');
NODE
