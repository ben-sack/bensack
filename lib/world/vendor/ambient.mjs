// Approved v0.12. Only CommonJS identifiers are renamed for Next/SWC; behavior is unchanged.
export default function install(globalThis) {
const legacyModule = undefined;
/* Ambient visual actors. The physics engine never depends on this legacyModule. */
(function(root){
'use strict';
const W=900,H=530, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const CLOUDS={meadow:[['cloud-small',120,114,21],['cloud-large',157,88,33],['cloud-medium',226,105,28],['cloud-large',692,108,53]],alpine:[['cloud-large',164,115,49],['cloud-small',650,122,20],['cloud-medium',741,110,28],['cloud-large',698,89,35]]};
const copy=x=>JSON.parse(JSON.stringify(x));
class AmbientWorld {
 constructor(){this.scenes={};this.nextId=1;this.time=0;this.wind=.38;this.selected=null;this.drag=null;this.active=true;for(const name of Object.keys(CLOUDS))this.reset(name);}
 reset(scene){if(!CLOUDS[scene])return;this.scenes[scene]={clouds:CLOUDS[scene].map(a=>this.createCloud(...a)),birds:[{id:this.nextId++,x:340,y:91,direction:1,speed:21,phase:.7},{id:this.nextId++,x:735,y:135,direction:-1,speed:17,phase:3.1}]};this.selected=null;this.drag=null;}
 createCloud(name,x,y,h){return {id:this.nextId++,name,x,y,h,opacity:.34,phase:(this.nextId*1.71)%6.28,rate:3+(this.nextId%3)*1.6};}
 addCloud(scene,name='cloud-medium'){const s=this.scenes[scene];if(!s||s.clouds.length>=16)return null;const c=this.createCloud(name,clamp(320+(s.clouds.length%5)*55,70,830),150, name==='cloud-large'?48:name==='cloud-small'?23:34);s.clouds.push(c);this.selected=c.id;return c;}
 addBird(scene){const s=this.scenes[scene];if(!s||s.birds.length>=12)return;const id=this.nextId++;s.birds.push({id,x:20+(id*83)%860,y:62+(id*29)%95,direction:id%2?1:-1,speed:16+(id%5)*2,phase:id*1.37});}
 removeBird(scene){this.scenes[scene]?.birds.pop();}
 removeCloud(scene){const s=this.scenes[scene];if(!s)return;s.clouds=s.clouds.filter(c=>c.id!==this.selected);this.selected=null;this.drag=null;}
 getCloud(scene,id=this.selected){return this.scenes[scene]?.clouds.find(c=>c.id===id)||null;}
 visualCloud(c){return {x:c.x,y:c.y+(this.drag?.id!==c.id?Math.sin(this.time*.37+c.phase)*1.6*this.wind:0)};}
 moveCloud(scene,id,x,y){const c=this.getCloud(scene,id);if(!c)return;c.x=clamp(x,0,W);c.y=clamp(y,c.h,245);}
 tick(dt,scene,opts){if(!this.active)return;this.time+=dt;const s=this.scenes[scene];if(!s)return;
  if(opts.sky)for(const c of s.clouds){if(c.id===this.drag?.id)continue;c.x+=c.rate*this.wind*dt;if(c.x>W+100)c.x=-100;}
  if(opts.birds)for(const b of s.birds){b.x+=b.speed*b.direction*dt;if(b.x>W+40)b.x=-40;if(b.x< -40)b.x=W+40;}
 }
 // Nine bend levels sampled at independent phases. Scale wind displacement, not size.
 vegetationFrame(index,layer){if(this.wind===0)return 0;const period=(layer==='trees'?7.8:5.4)/(0.7+this.wind*.6),phase=this.time/period+index*.173;const target=Math.sin(phase*Math.PI*2)*this.wind;let best=0,score=Infinity;const levels=[0,.25,.5,.75,1,-.25,-.5,-.75,-1];for(let i=0;i<levels.length;i++){const d=Math.abs(levels[i]-target);if(d<score){score=d;best=i;}}return best;}
 birdPose(b){const t=this.time+b.phase,glide=(t%5.4)>2.8;return {name:glide?'bird-glide':'bird-flap',frame:glide?0:Math.floor(t*8)%5,x:b.x,y:b.y+Math.sin(t*.9)*7,flip:b.direction<0};}
 snapshot(scene){return copy(this.scenes[scene]||{clouds:[],birds:[]});}
}
class AmbientRenderer {
 constructor(nature,manifest,urls){this.nature=nature;this.manifest=manifest;this.images={};this.ready=Promise.all(Object.entries(manifest.assets).flatMap(([name,a])=>['light','dark'].map(theme=>{const im=new Image();this.images[name+'-'+theme]=im;im.src=urls[a[theme]];return im.decode();})));}
 drawAsset(ctx,name,theme,x,y,h,opacity=1,flip=false,frame=0){const a=this.manifest.assets[name],im=this.images[name+'-'+theme];if(!a||!im?.naturalWidth)return;const f=a.frames[frame%a.frameCount],w=h*a.width/a.height;ctx.save();ctx.globalAlpha=opacity;ctx.translate(x,y);ctx.scale(flip?-1:1,1);ctx.drawImage(im,f.x,f.y,f.w,f.h,-w*a.anchor.x,-h*a.anchor.y,w,h);ctx.restore();}
 cloudBounds(c,model){const a=this.manifest.assets[c.name],v=model.visualCloud(c),w=c.h*a.width/a.height;return {x:v.x-w/2,y:v.y-c.h,w,h:c.h};}
 hitCloud(model,scene,x,y){const s=model.scenes[scene];if(!s)return null;return [...s.clouds].reverse().find(c=>{const b=this.cloudBounds(c,model);return x>=b.x-6&&x<=b.x+b.w+6&&y>=b.y-6&&y<=b.y+b.h+6;})||null;}
 draw(ctx,model,scene,theme,opts){const s=model.scenes[scene],config=root.SpriteNature.SCENES[scene];if(!s||!config)return;
  if(opts.sky)for(const c of s.clouds){const v=model.visualCloud(c);this.drawAsset(ctx,c.name,theme,v.x,v.y,c.h,c.opacity);}
  this.nature.draw(ctx,scene,theme,{sky:false,ridge:opts.ridge,trees:false,ground:false});
  if(opts.birds)for(const b of s.birds){const p=model.birdPose(b);this.drawAsset(ctx,p.name,theme,p.x,p.y,29,.58,p.flip,p.frame);}
  for(const layer of ['trees','ground'])if(opts[layer])for(const [i,a] of config[layer].entries()){
    let [name,x,y,h,opacity,flip]=a;if(name==='grass'&&flip){name='grass-mirror';flip=false;}
    if(this.manifest.assets[name])this.drawAsset(ctx,name,theme,x,y,h,opacity,flip,model.vegetationFrame(i+(layer==='trees'?0:11),layer));else this.nature.drawAsset(ctx,name,theme,x,y,h,opacity,flip);
  }
  if(opts.sky&&opts.edit){const c=model.getCloud(scene);if(c){const b=this.cloudBounds(c,model);ctx.save();ctx.strokeStyle=theme==='dark'?'#a2b5ae':'#738e82';ctx.setLineDash([3,3]);ctx.strokeRect(b.x-4,b.y-4,b.w+8,b.h+8);ctx.restore();}}
 }
}
root.SpriteAmbient={AmbientWorld,AmbientRenderer};if(typeof legacyModule!=='undefined')legacyModule.exports={AmbientWorld};
})(globalThis);

}
