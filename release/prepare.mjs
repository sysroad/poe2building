import {createReadStream, readFileSync, statSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const dir=process.argv[2];
const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;
const manifest=join(dir,'updates.json');
const feed=JSON.parse(readFileSync(manifest));
assert.equal(feed.format,1);
assert.equal(feed.appVersion,version);
assert.equal(feed.app.file,`PoE2-Builds-${version}-arm64.dmg`);
assert.equal(feed.full.file,'PoE2-Guide.sqlite');
assert.equal(feed.database.version,'2026.12.29.1');
assert.deepEqual(feed.patches,[]);
async function describe(file){
  const path=join(dir,file);
  const size=statSync(path).size;
  assert(size>0);
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(path))hash.update(chunk);
  return {file,size,sha256:hash.digest('hex')};
}
for(const record of [feed.app,feed.full])assert.deepEqual(await describe(record.file),record);
feed.windows=await describe(`PoE2-Builds-${version}-win-x64.zip`);
writeFileSync(manifest,JSON.stringify(feed,null,2)+'\n');
const assets=[feed.app,feed.windows,feed.full,await describe('updates.json')];
writeFileSync(join(dir,'SHA256SUMS'),assets.map(a=>a.sha256+'  '+a.file+'\n').join(''));
