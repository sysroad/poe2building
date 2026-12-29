import {guideImage} from './catalog.js';
export const maxSteps=40;
async function loadJSON(version,file) {
  const res=await fetch(guideImage(version,file+'.json'));
  if (!res.ok) throw Error();
  return res.json();
}

export async function loadMaterials(version,group) {
  const [materials,passives]=await Promise.all([loadJSON(version,'finish-materials'),
    group.slug==='Amulets'?loadJSON(version,'anoints'):[]]);
  return {materials,passives};
}
