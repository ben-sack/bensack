// Approved v0.12. Only CommonJS identifiers are renamed for Next/SWC; behavior is unchanged.
export default function install(globalThis) {
const legacyModule = undefined;
/* Ground companion. Independent of the human controller; world coordinates in CSS px. */
(function(root){'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const GROUND=490, SCALE=32/156;
class Companion {
 constructor(manifest,obstacles=[],{random=Math.random}={}){this.m=manifest;this.obstacles=obstacles;this.random=random;this.enabled=true;this.mode='follow';this.gaitMode='refined';this.reset();}
 reset(x=130){this.x=this.safe(x);this.y=GROUND;this.facing=1;this.state='idle';this.elapsed=0;this.distance=0;this.rest=0;this.petTime=0;this.callTime=0;this.wet=0;this.shelter=null;this.hop=null;this.roamTarget=null;this.action='waiting';this.moving=false;this.scene=null;}
 safe(x){x=clamp(x,43,857);for(const o of this.obstacles)if(x>o.x-26&&x<o.x+o.w+26)x=x<o.x+o.w/2?o.x-26:o.x+o.w+26;return x;}
 setState(s){if(s!==this.state){const old=this.clip(),next=this.clipFor(s);const phase=old?.stride&&next?.stride?(this.distance/(old.stride*SCALE))%1:0;this.state=s;this.elapsed=0;this.distance=next?.stride?phase*next.stride*SCALE:0;}}
 setGaitMode(mode){if(!['original','previous','refined'].includes(mode))throw Error('invalid gait mode');const old=this.clip();const phase=old?.stride?(this.distance/(old.stride*SCALE))%1:0;this.gaitMode=mode;const next=this.clip();if(next?.stride)this.distance=phase*next.stride*SCALE;}
 clipFor(name){return this.gaitMode==='original'&&this.m.originalGaits?.[name]?this.m.originalGaits[name]:this.gaitMode==='previous'&&this.m.previousGaits?.[name]?this.m.previousGaits[name]:this.m.animations[name];}
 setMode(mode){if(!['follow','roam','stay'].includes(mode))throw Error('invalid companion mode');this.mode=mode;this.callTime=0;this.roamTarget=null;this.rest=0;}
 call(){this.mode='follow';this.callTime=8;this.rest=0;}
 pet(){this.petTime=2.5;this.rest=0;}
 clip(){return this.clipFor(this.state);}
 frameIndex(){const c=this.clip();let i=c.stride?Math.floor(this.distance/(c.stride*SCALE)*c.frames.length):Math.floor(this.elapsed*c.fps);return c.loop?i%c.frames.length:Math.min(i,c.frames.length-1);}
 frame(){return this.m.frames[this.clip().frames[this.frameIndex()]];}
 done(){return this.elapsed>=this.clip().frames.length/this.clip().fps;}
 speed(name){const c=this.clipFor(name);return c.stride*SCALE*c.fps/c.frames.length;}
 tick(dt,human,weather,scene,opts){if(!this.enabled)return;this.elapsed+=dt;this.petTime=Math.max(0,this.petTime-dt);this.callTime=Math.max(0,this.callTime-dt);
  if(this.scene!==scene){this.scene=scene;this.shelter=null;this.wet=0;}
  if(this.hop){const h=this.hop;h.t=Math.min(1,h.t+dt/.76);this.x=h.start+(h.end-h.start)*h.t;this.y=GROUND-45*4*h.t*(1-h.t);this.action='leap over rock';if(h.t>=1){this.hop=null;this.y=GROUND;this.setState('idle');}return;}
  const exposure=weather.exposure(scene,this.x,GROUND-24,opts);this.wet=exposure.rain>.15||exposure.snow>.4?this.wet+dt:0;
  if(this.shelter&&(!opts.trees||!weather.enabled||!opts.sky||!weather.shelters(scene,opts).some(t=>t.name===this.shelter.name&&Math.abs(t.x-this.shelter.x)<1)))this.shelter=null;
  if(this.shelter){this.shelter.age+=dt;const old=weather.rawAt(scene,this.shelter.origin,GROUND-24,opts);if((old.rain<.1&&old.snow<.1)||this.shelter.age>18){this.shelter=null;this.wet=0;}}
  if(!this.shelter&&this.wet>.55){const trees=weather.shelters(scene,opts).filter(t=>{const e=weather.exposure(scene,t.x,GROUND-24,opts);return e.rain<.1&&e.snow<.1&&this.safe(t.x)===t.x;}).sort((a,b)=>Math.abs(a.x-this.x)-Math.abs(b.x-this.x));if(trees.length)this.shelter={...trees[0],origin:this.x,age:0};}
  let target=this.x;let purpose='resting';
  if(this.shelter){target=this.safe(this.shelter.x);purpose='seek shelter';}
  else if(this.petTime>0){purpose='being petted';}
  else if(this.mode==='follow'){const gap=this.callTime>0?29:46;const sign=Math.sign(human.x-this.x)||human.facing||1;target=this.safe(human.x-sign*gap);if(Math.abs(human.x-this.x)<gap+5)target=this.x;purpose=human.y<GROUND-20?'wait below human':'follow human';}
  else if(this.mode==='roam'){if(this.roamTarget===null&&this.rest>2.5)this.roamTarget=this.safe(60+this.random()*780);target=this.roamTarget??this.x;purpose='explore';}
  const delta=target-this.x;const threshold=this.moving?3:10;
  if(Math.abs(delta)>threshold){this.moving=true;this.rest=0;this.action=purpose;
   if(['sit','sleep','sitDown','lieDown'].includes(this.state)){this.setState(this.state==='sit'?'standUp':'wake');return;}
   if(['standUp','wake'].includes(this.state)&&!this.done())return;
   const d=Math.sign(delta);this.facing=d;const o=this.obstacles.find(o=>d>0?this.x<=o.x-26&&target>=o.x+o.w+26:this.x>=o.x+o.w+26&&target<=o.x-26);
   const launch=o?(d>0?o.x-26:o.x+o.w+26):target;
   if(o&&Math.abs(launch-this.x)<2){this.hop={start:this.x,end:d>0?o.x+o.w+26:o.x-26,t:0};this.setState('leap');return;}
   const gait=Math.abs(delta)>(this.state==='trot'?78:100)?'trot':'walk';this.setState(gait);const step=Math.min(this.speed(gait)*dt,Math.abs(launch-this.x));this.x+=d*step;this.distance+=step;return;
  }
  this.moving=false;if(this.mode==='roam'&&this.roamTarget!==null)this.roamTarget=null;
  this.rest+=dt;this.action=this.shelter?'rest under tree':this.petTime>0?'being petted':this.mode==='follow'&&human.y<GROUND-20?'wait below human':'resting';
  if(this.petTime>0){if(this.state==='sleep'||this.state==='lieDown')this.setState('wake');if(this.state==='wake'&&!this.done())return;this.setState('wag');return;}
  if(['wake','standUp'].includes(this.state)&&!this.done())return;
  if(this.state==='sitDown'){if(this.done())this.setState('sit');return;}
  if(this.state==='lieDown'){if(this.done())this.setState('sleep');return;}
  if(this.state==='sleep')return;
  if(this.rest>12){this.setState('lieDown');return;}
  if(this.rest>4){if(this.state!=='sit')this.setState('sitDown');return;}
  this.setState('idle');
 }
}
class DogRenderer{constructor(manifest,urls){this.m=manifest;this.images=[new Image(),new Image()];this.images[0].src=urls.light;this.images[1].src=urls.dark;this.ready=Promise.all(this.images.map(im=>im.decode()));}
 draw(ctx,dog,dark){if(!dog.enabled)return;const f=dog.frame();ctx.save();ctx.translate(dog.x,dog.y);ctx.scale(dog.facing*SCALE,SCALE);ctx.imageSmoothingEnabled=true;ctx.drawImage(this.images[dark?1:0],f.x,f.y,f.w,f.h,-f.anchor.x,-f.anchor.y,f.w,f.h);ctx.restore();}
 hit(dog,x,y){return dog.enabled&&Math.abs(x-dog.x)<27&&y<=dog.y+4&&y>=dog.y-36;}}
const api={Companion,DogRenderer,SCALE};root.SpriteCompanion=api;if(typeof legacyModule!=='undefined')legacyModule.exports=api;
})(globalThis);

}
