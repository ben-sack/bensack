// Approved v0.12. Only CommonJS identifiers are renamed for Next/SWC; behavior is unchanged.
export default function install(globalThis) {
const legacyModule = undefined;
/* Purely visual scenery: no writes to the simulation or navigation. */
(function(root){
'use strict';
// Placement: asset name, center x, bottom y, height, opacity, optional flip.
// A small number of repeatable modules form two complete compositions.
const SCENES={
 meadow:{sky:[['clouds',175,116,65,.34],['cloud',692,108,53,.32]],ridge:[['mountains',380,300,169,.32],['hills',680,383,135,.35],['hills',135,409,112,.24,1]],trees:[['pine-pair',75,464,142,.28],['pine-short',343,449,105,.25],['pine-tall',543,490,174,.48],['tree',839,490,165,.52]],ground:[['rocks',105,490,23,.65],['grass',53,490,18,.65],['shrub',314,490,28,.52],['grass',403,490,19,.58,1],['grass',610,490,17,.57],['rocks',678,490,17,.55,1],['grass',865,490,16,.5]]},
 alpine:{sky:[['cloud',164,115,49,.34],['clouds',704,116,62,.3,1]],ridge:[['mountains',250,333,194,.42],['mountains',664,316,161,.25,1],['hills',478,416,112,.32]],trees:[['pine-tall',52,490,205,.56],['pine-short',132,480,124,.38],['pine-pair',368,468,130,.34,1],['pine-tall',620,490,181,.50,1],['pine-pair',837,490,132,.46]],ground:[['grass',94,490,16,.58],['rocks',293,490,21,.64],['grass',467,490,19,.56],['shrub',691,490,26,.55],['grass',864,490,13,.6,1]]}
};
class NatureRenderer{
 constructor(manifest,urls){this.manifest=manifest;this.images={};this.cache=new Map();this.ready=Promise.all(Object.entries(manifest.assets).flatMap(([name,asset])=>['light','dark'].map(theme=>{const img=new Image();this.images[name+'-'+theme]=img;img.src=urls[asset[theme]];return img.decode();})));}
 drawAsset(ctx,name,theme,x,y,h,opacity=1,flip=false){const img=this.images[name+'-'+theme];if(!img?.naturalWidth)return;const w=h*img.naturalWidth/img.naturalHeight;ctx.save();ctx.globalAlpha=opacity;ctx.translate(x,y);ctx.scale(flip?-1:1,1);ctx.drawImage(img,-w/2,-h,w,h);ctx.restore();}
 draw(ctx,scene,theme,opts){const key=JSON.stringify([scene,theme,opts]);let c=this.cache.get(key);if(!c){c=document.createElement('canvas');c.width=1800;c.height=1060;const g=c.getContext('2d');g.scale(2,2);const config=SCENES[scene]||SCENES.meadow;for(const layer of ['sky','ridge','trees','ground'])if(opts[layer])for(const a of config[layer])this.drawAsset(g,a[0],theme,...a.slice(1));this.cache.set(key,c);if(this.cache.size>24)this.cache.delete(this.cache.keys().next().value);}ctx.drawImage(c,0,0,900,530);}
 obstacle(ctx,o,theme){const img=this.images['boulder-'+theme];ctx.save();ctx.globalAlpha=.87;ctx.drawImage(img,o.x-1,o.y-1,o.w+2,o.bottom-o.y+2);ctx.restore();}
}
root.SpriteNature={NatureRenderer,SCENES};
})(globalThis);

}
