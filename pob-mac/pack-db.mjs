// Build an information-only DB from local guide sources. No local user DB is opened.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, readdirSync, mkdirSync, renameSync, writeFileSync,statSync} from 'node:fs';
import {dirname, extname, resolve, basename, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {parseArgs} from 'node:util';
const {values:args}=parseArgs({options:{out:{type:'string'},version:{type:'string'},base:{type:'string'},app:{type:'string'}}});
const dest=resolve(args.out||fileURLToPath(new URL('../storage/pob-mac/dist',import.meta.url)));
const version=args.version||new Date().toISOString().slice(0,10).split('-').map(Number).join('.')+'.1';
const pattern=/^[1-9]\d{3}\.([1-9]|1[012])\.([1-9]|[12]\d|3[01])\.[1-9]\d{0,5}$/;
if(!pattern.test(version)) throw Error('Use YYYY.M.D.revision with a positive revision');
const hash=data=>createHash('sha256').update(data).digest('hex');
const compare=(a,b)=>a.localeCompare(b,'en',{numeric:true});
const output=join(dest,'PoE2-Guide.sqlite');
if(args.base && resolve(args.base)===output) throw Error('Use a separate output directory for the next release');
mkdirSync(dest,{recursive:true});
const temp=output+'.'+process.pid+'.tmp';
const db=new DatabaseSync(temp);
db.exec(`PRAGMA application_id=1347372338; PRAGMA user_version=1;
BEGIN;
CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE files(path TEXT NOT NULL,part TEXT NOT NULL,bytes BLOB NOT NULL,PRIMARY KEY(path,part)) WITHOUT ROWID;`);
const insert=db.prepare('INSERT INTO files VALUES(?,?,?)');
const info=db.prepare('INSERT INTO metadata VALUES(?,?)');
const put=(path,body)=>{
  const size=256*1024;
  for(let i=0;i<body.length;i+=size) insert.run('/'+path,String(i/size).padStart(8,'0'),body.subarray(i,i+size));
};
const json=(path,data)=>put(path,Buffer.from(JSON.stringify(data)));
const record=(path,id,data)=>insert.run('/'+path,String(id),Buffer.from(JSON.stringify(data)));
// One record per article or chapter. Updating one article leaves other parts unchanged.
const root=fileURLToPath(new URL('../guide-data/',import.meta.url));
const source=path=>JSON.parse(readFileSync(join(root,path),'utf8'));
const topics={};
for(const key of ['campaign','chapters','bosses','farms','patches','tips','streamers']){
  const articles=source('articles/'+key+'.json');
  if(!Array.isArray(articles)||!articles.length)throw Error('Missing guide '+key);
  topics[key]=articles;
  articles.forEach((article,i)=>record('api/guide/'+key,String(i).padStart(6,'0'),article));
}
json('api/atlas',source('atlas.json'));
const releases=readdirSync(join(root,'versions')).filter(v=>/^\d+\.\d+$/.test(v)).sort(compare);
if(!releases.length)throw Error('No game versions in guide-data');
let searches=0;
for(const v of releases){
  const base='versions/'+v;
  const release=source(base+'/info.json');
  if(release.version!==v)throw Error('Unexpected game version '+v);
  json('api/'+base,release);
  for(const category of ['skills','passives']){
    const path=base+'/'+category;
    const lines=readFileSync(join(root,path+'.jsonl'),'utf8').trim().split('\n');
    const {skills,supports,nodes}=release.counts;
    if(lines.length!==(category==='skills'?skills+supports:nodes))throw Error('Count mismatch in '+path);
    for(const line of lines){
      const [id,row]=JSON.parse(line);
      if(!id||!row.item||typeof row.q!=='string')throw Error('Invalid search record in '+path);
      record('api/'+path,id,row);
      searches++;
    }
  }
}
// Keep the DB input directory separate from the application and from user storage.
function addMedia(folder){
  for(const entry of readdirSync(join(root,folder),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
    const path=folder+'/'+entry.name;
    if(entry.name.startsWith('.'))continue;
    if(entry.isDirectory()){addMedia(path);continue;}
    if(!entry.isFile()||!['.webp','.jpg','.json','.svg','.woff2','.txt','.png'].includes(extname(path)))throw Error(path);
    put(path,readFileSync(join(root,path)));
  }
}
addMedia('assets');
const digest=createHash('sha256');
for(const {path,part,bytes} of db.prepare('SELECT * FROM files ORDER BY path,part').iterate()){
  digest.update(path+'\0'+part+'\0').update(createHash('sha256').update(bytes).digest());
}
const metadata={version,content:digest.digest('hex'),releases:releases.join(', '),articles:Object.values(topics).flat().length,parts:db.prepare('SELECT count(*) n FROM files').get().n,search:searches};
for(const [key,value] of Object.entries(metadata)) info.run(key,String(value));
db.exec('COMMIT');
if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok') throw Error('DB check failed');
const describe=file=>({file:basename(file),size:statSync(file).size,sha256:hash(readFileSync(file))});
const manifest={format:1,appVersion:'0.0.1',database:metadata,patches:[]};
if(args.base){
  db.prepare('ATTACH DATABASE ? AS prior').run(resolve(args.base));
  const previous=Object.fromEntries(db.prepare('SELECT key,value FROM prior.metadata').all().map(r=>[r.key,r.value]));
  if(!pattern.test(previous.version) || compare(previous.version,version)>=0) throw Error('DB release must be newer than '+previous.version);
  const path=join(dest,'PoE2-'+previous.version+'-to-'+version+'.poe2patch');
  db.prepare('ATTACH DATABASE ? AS delta').run(path+'.tmp'+process.pid);
  db.exec(`PRAGMA delta.application_id=1347372339; PRAGMA delta.user_version=1;
    BEGIN;
    CREATE TABLE delta.metadata AS SELECT * FROM main.metadata;
    INSERT INTO delta.metadata SELECT 'base_'||key,value FROM prior.metadata WHERE key IN ('version','content');
    CREATE TABLE delta.files(path TEXT NOT NULL,part TEXT NOT NULL,bytes BLOB,PRIMARY KEY(path,part)) WITHOUT ROWID;
    INSERT INTO delta.files SELECT n.path,n.part,n.bytes FROM main.files n LEFT JOIN prior.files p USING(path,part)
      WHERE p.bytes IS NULL OR n.bytes!=p.bytes;
    INSERT INTO delta.files SELECT p.path,p.part,NULL FROM prior.files p LEFT JOIN main.files n USING(path,part) WHERE n.path IS NULL;
    COMMIT;`);
  const changes=db.prepare('SELECT count(*) n FROM delta.files').get().n;
  db.exec('DETACH DATABASE delta; DETACH DATABASE prior');
  renameSync(path+'.tmp'+process.pid,path);
  manifest.patches.push({from:previous.version,baseContent:previous.content,changes,...describe(path)});
}
db.close();
renameSync(temp,output);
manifest.full=describe(output);
if(args.app) manifest.app=describe(resolve(args.app));
writeFileSync(join(dest,'updates.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(output,metadata,manifest.patches);
