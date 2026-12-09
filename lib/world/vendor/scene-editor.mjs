// Approved v0.12. Only CommonJS identifiers are renamed for Next/SWC; behavior is unchanged.
export default function install(globalThis) {
const legacyModule = undefined;
/* Versioned, bounded scene configuration. Runtime actors are not persisted. */
(function(root){'use strict';
const clone=o=>JSON.parse(JSON.stringify(o));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const names={trees:['pine-tall','pine-short','pine-pair','tree'],ground:['grass','shrub','rocks'],ridge:['mountains','hills'],rocks:['boulder']};
const num=(v,a,b)=>{if(typeof v!=='number'||!Number.isFinite(v))throw Error('Invalid number');return clamp(v,a,b);};
function validate(data){if(!data||data.version!==1||!data.scenes)throw Error('Unsupported scene format');const out={version:1,scenes:{},settings:{}};
 for(const scene of ['meadow','alpine']){const s=data.scenes[scene];if(!s)throw Error('Missing '+scene);const dest={};for(const [layer,allowed] of Object.entries(names)){if(!Array.isArray(s[layer])||s[layer].length>30)throw Error('Invalid '+layer);dest[layer]=s[layer].map(a=>{if(!Array.isArray(a)||!allowed.includes(a[0]))throw Error('Unknown asset');return [a[0],num(a[1],layer==='rocks'?65:0,layer==='rocks'?835:900),num(a[2],60,490),num(a[3],layer==='rocks'?18:8,layer==='rocks'?55:260),num(a[4],.1,1),a[5]?1:0];});if(layer==='rocks')dest[layer].forEach(a=>a[2]=490);}
 if(!Array.isArray(s.clouds)||s.clouds.length>16||!Array.isArray(s.birds)||s.birds.length>12)throw Error('Invalid sky actors');dest.clouds=s.clouds.map(c=>{if(!['cloud-small','cloud-medium','cloud-large'].includes(c.name)||!['none','rain','snow'].includes(c.weather?.type))throw Error('Invalid cloud');const h=num(c.h,12,100);return {name:c.name,x:num(c.x,-100,1000),y:num(c.y,h,245),h,weather:{type:c.weather.type,intensity:num(c.weather.intensity,0,1)}};});dest.birds=s.birds.map(b=>({x:num(b.x,-40,940),y:num(b.y,25,220),direction:b.direction<0?-1:1}));out.scenes[scene]=dest;}
 const settings=data.settings||{};out.settings={scene:settings.scene==='alpine'?'alpine':'meadow',dark:!!settings.dark,wind:num(settings.wind??.38,0,1),pace:['quiet','balanced','active'].includes(settings.pace)?settings.pace:'balanced',dog:settings.dog!==false,dogMode:['follow','roam','stay'].includes(settings.dogMode)?settings.dogMode:'follow',layers:{}};for(const k of ['sky','ridge','trees','ground','birds','weatherOn','shelterOn','ambientOn'])out.settings.layers[k]=settings.layers?.[k]!==false;return out;}
function rockGeometry(rocks){return rocks.map((a,i)=>({id:'natural-rock-'+i,x:a[1]-a[3]*.9,y:490-a[3],w:a[3]*1.8,bottom:490,seatable:true}));}
const api={clone,validate,names,rockGeometry};root.SpriteSceneEditor=api;if(typeof legacyModule!=='undefined')legacyModule.exports=api;
})(globalThis);

}
