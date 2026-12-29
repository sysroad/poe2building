// A loaded guide keeps one search index per game version and category.
// Opening a different DB reloads the document and drops these entries.
const indexes=new Map();
function loadIndex(path){
  if(!indexes.has(path)){
    indexes.set(path,fetch(path).then(response=>{
      if(!response.ok)throw Error();
      return response.json();
    }).catch(error=>{indexes.delete(path);throw error;}));
  }
  return indexes.get(path);
}
export async function localSearch(base,passive,params,signal){
  const path=base+(passive?'/passives':'/skills');
  const index=await loadIndex(path);
  signal?.throwIfAborted();
  const needle=params.get('q').replace(/[ _]/g,'').toLowerCase();
  const rows=index.filter(row=>row.q.includes(needle)&&(!params.has('kind')||row.kind===params.get('kind')));
  const start=Number(params.get('offset'));
  return {total:rows.length,items:rows.slice(start,start+Number(params.get('limit'))).map(r=>r.item)};
}
