// Approved v0.12. Only CommonJS identifiers are renamed for Next/SWC; behavior is unchanged.
export default function install(globalThis) {
const legacyModule = undefined;
/* Physics prototype. Coordinates are world CSS px; y is the active anchor. */
(function(root){
'use strict';
const W=900,H=530, STEP=1/120, G=1050, JUMP=410;
const PLATFORMS=[{id:'ground',x:20,y:490,w:860},{id:'line-01',x:105,y:385,w:360},{id:'line-02',x:355,y:280,w:365},{id:'line-03',x:585,y:175,w:265}];
const OBSTACLES=[{id:'stone-01',x:755,y:466,w:28,bottom:490}];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
class World {
 constructor(manifest,options={}){this.m=manifest;this.obstacles=options.obstacles||[];this.platforms=[...PLATFORMS,...this.obstacles.map(o=>({...o,solid:true}))];this.scale=56/manifest.nominalStandingHeight;this.autoGrab=true;this.reset();}
 reset(where='ground'){const p=PLATFORMS.find(p=>p.id===where)||PLATFORMS[0]; this.x=where==='runway'?720:where==='ground'?190:p.x+p.w/2;this.y=p.y;this.vx=0;this.vy=0;this.facing=1;this.platform=p;this.state='idle';this.elapsed=0;this.distance=0;this.time=0;this.grabCooldown=0;this.hangMoving=false;this.hangDistance=0;this.hangDirection=0;this.fallOrigin='jump';this.jumpStyle='stationary';this.history=['idle'];this.lastEvents=[];}
 setState(s){if(this.state===s)return;this.state=s;this.elapsed=0;this.distance=0;this.history.push(s);if(this.history.length>12)this.history.shift();}
 clipName(){if(this.state==='jump'&&this.jumpStyle!=='stationary')return this.jumpStyle+'Jump';if(this.state==='fall'){if(this.fallOrigin==='release')return 'fallRelease';if(this.fallOrigin==='edge')return 'fallEdge';if(this.jumpStyle!=='stationary')return this.jumpStyle+'JumpFall';return 'fall';}return this.state;}
 clip(){return this.m.animations[this.clipName()];}
 frameIndex(){const c=this.clip();let i;if(this.state==='walk')i=Math.floor(this.distance/(c.stride*this.scale)*c.frames.length+1e-8);else if(this.state==='run')i=Math.floor(this.distance/(c.stride*this.scale)*c.frames.length+1e-8);else if(this.state==='jump'){const n=this.jumpStyle==='stationary'?5:c.frames.length;i=Math.min(n-1,Math.floor(clamp(1+this.vy/JUMP,0,1)*n+1e-8));}else if(this.state==='fall'&&this.fallOrigin==='jump'&&this.jumpStyle!=='stationary')i=Math.min(c.frames.length-1,Math.floor(clamp(this.vy/JUMP,0,1)*c.frames.length+1e-8));else i=Math.floor(this.elapsed*c.fps+1e-8);return c.loop?i%c.frames.length:Math.min(i,c.frames.length-1);}
 visualOffsetY(){return (this.clip().visualOffsetsY?.[this.frameIndex()]||0)*this.scale;}
 frame(){return this.m.frames[this.clip().frames[this.frameIndex()]];}
 done(){return this.elapsed+1e-8>=this.clip().frames.length/this.clip().fps;}
 gripMargin(p){return Math.min(32*this.scale,p.w/2);}
 canGrip(p,x=this.x){const margin=this.gripMargin(p);return p.id!=='ground'&&!p.solid&&x>=p.x+margin&&x<=p.x+p.w-margin;}
 feetOffset(){return [146,131,121,132,142,147][this.state==='hang'?this.frameIndex():0]*this.scale;}
 release(){this.hangMoving=false;this.hangDistance=0;this.hangDirection=0;this.y+=this.feetOffset();this.vy=30;this.vx=0;this.platform=null;this.grabCooldown=.35;this.fallOrigin='release';this.setState('fall');}
 grip(p){this.platform=p;const margin=this.gripMargin(p);this.x=clamp(this.x,p.x+margin,p.x+p.w-margin);this.hangMoving=false;this.hangDistance=0;this.hangDirection=0;this.y=p.y;this.vx=0;this.vy=0;this.setState('hang');}
 moveX(dx,feetY){
  const previous=this.x;let next=clamp(previous+dx,20,W-20);const radius=6;
  for(const o of this.obstacles){
   if(feetY<=o.y+1e-6||feetY>o.bottom+1e-6)continue;
   if(dx>0&&previous<=o.x-radius&&next>o.x-radius)next=o.x-radius;
   else if(dx<0&&previous>=o.x+o.w+radius&&next<o.x+o.w+radius)next=o.x+o.w+radius;
  }
  this.x=next;return Math.abs(next-previous);
 }
 tick(dt,input={}){
  if(!(dt>0&&dt<=.05))throw new Error('tick requires dt in (0,.05]');
  this.time+=dt;this.elapsed+=dt;this.grabCooldown=Math.max(0,this.grabCooldown-dt);
  const dir=(input.right?1:0)-(input.left?1:0);const walkSpeed=this.clipSpeed('walk'),runSpeed=this.clipSpeed('run');
  if(this.state==='climbUp'||this.state==='climbDown'){
   if(this.done()){if(this.state==='climbUp'){this.y=this.platform.y;this.setState('idle');}else {this.hangMoving=false;this.hangDistance=0;this.hangDirection=0;this.setState('hang');}}return;
  }
  if(this.state==='hang'){
   if(input.up){this.hangMoving=false;this.hangDistance=0;this.hangDirection=0;this.vx=0;this.setState('climbUp');return;}if(input.down||input.drop||input.jump){this.release();return;}
   const p=this.platform,margin=this.gripMargin(p),speed=54*this.scale; // 72 atlas px stride at 0.75 cycles/s
   const previous=this.x;this.x=clamp(previous+dir*speed*dt,p.x+margin,p.x+p.w-margin);
   const dx=this.x-previous;this.vx=dx/dt;this.vy=0;this.y=p.y;
   if(Math.abs(dx)>1e-9){if(!this.hangMoving||this.hangDirection!==dir)this.hangDistance=0;this.hangMoving=true;this.hangDirection=dir;this.facing=dir;this.hangDistance+=Math.abs(dx);this.elapsed=0;}
   else {if(this.hangMoving)this.elapsed=0;this.hangMoving=false;this.hangDirection=0;this.hangDistance=0;}
   return;
  }
  if(this.platform){
   if(input.down&&this.canGrip(this.platform)){this.vx=0;this.vy=0;this.setState('climbDown');return;}
   if(input.jump){const launchDir=dir||((this.state==='walk'||this.state==='run')?Math.sign(this.vx):0);const running=dir?!!input.run:this.state==='run';this.jumpStyle=launchDir?(running?'run':'walk'):'stationary';this.platform=null;this.vy=-JUMP;this.vx=launchDir*(running?runSpeed:walkSpeed);if(launchDir)this.facing=launchDir;this.setState('jump');return;}
   if(this.state==='land'&&!this.done()){this.vx=0;return;}
   if(dir)this.facing=dir;
   this.vx=dir*(input.run?runSpeed:walkSpeed);this.vy=0;
   this.setState(dir?(input.run?'run':'walk'):'idle');
   const dx=this.vx*dt;this.distance+=this.moveX(dx,this.y);
   if(this.x<this.platform.x||this.x>this.platform.x+this.platform.w){this.platform=null;this.vy=0;this.fallOrigin='edge';this.setState('fall');}
   return;
  }
  if(dir){this.facing=dir;this.vx=dir*(input.run?runSpeed:walkSpeed);}else this.vx*=Math.exp(-((this.state==='jump'||(this.state==='fall'&&this.fallOrigin==='jump'))&&this.jumpStyle!=='stationary'?1:5)*dt);
  const oldY=this.y,oldX=this.x;
  this.vy+=G*dt;this.y+=this.vy*dt;this.moveX(this.vx*dt,this.y);
  if(this.vy>=0&&this.state==='jump'){this.fallOrigin='jump';this.setState('fall');}
  // Only grip a line crossed upward by the reach point. No snap from across the room.
  const reach=114*this.scale;
  if(this.vy<0&&this.grabCooldown===0&&((this.autoGrab&&input.allowAutoGrab!==false)||input.grab)){
   const candidates=this.platforms.filter(p=>oldY-reach>=p.y&&this.y-reach<=p.y&&this.y>p.y&&this.canGrip(p));
   if(candidates.length){this.grip(candidates.sort((a,b)=>b.y-a.y)[0]);return;}
  }
  if(this.vy>=0){
   const hits=this.platforms.filter(p=>oldY<=p.y&&this.y>=p.y&&this.x>=p.x&&this.x<=p.x+p.w).sort((a,b)=>a.y-b.y);
   if(hits.length){const moving=this.fallOrigin==='jump'&&this.jumpStyle!=='stationary'&&dir!==0;this.platform=hits[0];this.y=hits[0].y;this.vy=0;if(moving){this.vx=dir*(input.run?runSpeed:walkSpeed);this.facing=dir;this.setState(input.run?'run':'walk');}else{this.vx=0;this.setState('land');}this.jumpStyle='stationary';return;}
  }
  if(this.y>H+120)this.reset();
 }
 clipSpeed(name){const c=this.m.animations[name];return c.stride*this.scale*c.fps/c.frames.length;}
}
const api={World,PLATFORMS,OBSTACLES,W,H,STEP,G,JUMP};if(typeof legacyModule!=='undefined'&&legacyModule.exports)legacyModule.exports=api;else root.SpritePhysics=api;
})(typeof globalThis!=='undefined'?globalThis:this);

}
