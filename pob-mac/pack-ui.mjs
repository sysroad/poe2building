// Package only the local renderers.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { portraits } from './pages/portraits.js';

const src=fileURLToPath(new URL('./pages/',import.meta.url));
const out=process.argv[2]||fileURLToPath(new URL('../storage/pob-mac/guide-ui/',import.meta.url));
function include(root,file){
  const dest=join(out,file);
  mkdirSync(dirname(dest),{recursive:true});
  copyFileSync(join(root,file),dest);
}
for(const file of readdirSync(src)){
  if(/^[a-z0-9.-]+\.(js|css|html)$/.test(file))include(src,file);
}
for(const {file} of Object.values(portraits)){
  if(!/^[a-z0-9-]+\.webp$/.test(file))throw Error(file);
  include(src,'portraits/'+file);
}
for(const file of ['base.css','desktop.js','library.html','library.css','library.js','character.html','character.css','character.js']){
  include(fileURLToPath(new URL('./guide/',import.meta.url)),file);
}
console.log('Offline guide,',Object.keys(portraits).length,'portraits');
