import { assetUrl } from './asset-url.js';
export const imageRoot = version => 'assets/game/'+version+'/';
export const guideImage = (version,relative) => assetUrl(imageRoot(version)+relative);
export const craftSprite = (version,index) => `<svg class="cs-icon" aria-hidden="true" viewBox="${index%8*168} ${Math.floor(index%64/8)*168} 168 168">
  <image width="1344" height="1344" href="${guideImage(version,'crafting-'+Math.floor(index/64)+'.webp')}"/></svg>`;
