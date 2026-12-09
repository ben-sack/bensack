// Approved v0.12. Only CommonJS identifiers are renamed for Next/SWC; behavior is unchanged.
export default function install(globalThis) {
const legacyModule = undefined;
/* Goal-driven navigation. Pure decision layer: no sprite or position writes. */
(function(root){'use strict';
const P=typeof legacyModule!=='undefined'&&legacyModule.exports?legacyRequire('./engine'):root.SpritePhysics;
const {PLATFORMS,G,JUMP}=P;const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const dirInput=(d,run=false)=>({left:d<0,right:d>0,run});
function routeBetween(from,to,world){
 const surfaces=world.platforms.filter(p=>!p.solid),margin=22;
 const reach=114*world.scale+JUMP*JUMP/(2*G)-5;
 const edges=(a)=>surfaces.filter(b=>b.id!==a.id&&Math.abs(a.y-b.y)<=reach&&Math.abs(a.y-b.y)>=80&&Math.max(a.x,b.x)+margin<=Math.min(a.x+a.w,b.x+b.w)-margin).map(b=>({to:b.id,lo:Math.max(a.x,b.x)+margin,hi:Math.min(a.x+a.w,b.x+b.w)-margin,kind:b.y<a.y?'up':'down'}));
 const queue=[{id:from,route:[]}],seen=new Set([from]);
 while(queue.length){const n=queue.shift();if(n.id===to)return n.route;const a=surfaces.find(p=>p.id===n.id);if(!a)continue;for(const e of edges(a)){if(seen.has(e.to))continue;seen.add(e.to);queue.push({id:e.to,route:[...n.route,{from:n.id,...e}]});}}
 return null;
}
class Navigator{
 constructor(world,{random=Math.random}={}){this.world=world;this.random=random;this.mode='manual';this.goal=null;this.route=[];this.action='manual control';this.transition=null;this.obstacle=null;this.wait=0;this.age=0;this.completed=0;this.events=[];this.visited=new Set();}
 log(msg){this.events.push({t:this.world.time,msg});if(this.events.length>18)this.events.shift();}
 setMode(mode){this.mode=mode;this.goal=null;this.route=[];this.transition=null;this.obstacle=null;this.wait=0;this.age=0;this.action=mode==='manual'?'manual control':'choose a destination';if(mode==='roam')this.chooseGoal();}
 setGoal(id,x){const p=this.world.platforms.find(p=>p.id===id&&!p.solid);if(!p)return false;let safe=clamp(x??p.x+p.w/2,p.x+23,p.x+p.w-23);for(const o of this.world.obstacles)if(p.y===o.bottom&&safe>o.x-15&&safe<o.x+o.w+15)safe=clamp(safe<o.x+o.w/2?o.x-25:o.x+o.w+25,p.x+23,p.x+p.w-23);this.goal={id,x:safe,y:p.y};if(this.mode==='manual')this.mode='target';this.route=[];this.transition=null;this.obstacle=null;this.age=0;this.wait=0;this.log(`goal ${id} @ ${Math.round(safe)}`);return true;}
 chooseGoal(){const w=this.world;const available=PLATFORMS.filter(p=>p.id!==w.platform?.id);const novel=available.filter(p=>!this.visited.has(p.id));const pool=novel.length?novel:available;const p=pool[Math.floor(this.random()*pool.length)];if(p)this.setGoal(p.id,p.x+p.w*(.2+.6*this.random()));}
 moveTo(x){const w=this.world,d=Math.sign(x-w.x);if(Math.abs(x-w.x)<1.3)return {};
  if(w.platform?.id==='ground'){
   const o=w.obstacles.find(o=>d>0?w.x<=o.x-6&&x>=o.x+o.w+8:w.x>=o.x+o.w+6&&x<=o.x-8);
   if(o){const launch=d>0?o.x-22:o.x+o.w+22;if((launch-w.x)*d<=1.3){this.obstacle={id:o.id,dir:d};this.action='leap over '+o.id;this.log(this.action);return {...dirInput(d,true),jump:true,allowAutoGrab:false};}this.action='approach '+o.id;return dirInput(d);}
  }
  this.action='walk toward '+Math.round(x);return dirInput(d);
 }
 tick(dt){const w=this.world;if(this.mode==='manual')return {};
  if(!this.goal){if(this.mode==='roam'){this.wait+=dt;this.action='look around';if(this.wait>=1.8)this.chooseGoal();}return {};}
  this.age+=dt;if(this.age>55){this.log('route timed out; no teleport');this.action='route timed out';this.goal=null;this.transition=null;this.obstacle=null;this.route=[];this.wait=0;if(this.mode==='target')this.mode='manual';return {};}
  if(this.obstacle){const o=this.obstacle;if(!w.platform){this.action='clear obstacle in flight';return {...dirInput(o.dir,true),allowAutoGrab:false};}this.log('obstacle landing: '+w.platform.id);this.obstacle=null;}
  if(w.state==='climbUp'||w.state==='climbDown'){this.action=w.state==='climbUp'?'pull up onto divider':'lower to underside';return {};}
  if(w.state==='hang'){
   if(w.elapsed<.42){this.action='settle into grip';return {};}
   if(this.transition?.kind==='down'){this.action='release to lower surface';return {down:true};}
   this.action='pull up onto '+w.platform.id;return {up:true};
  }
  if(!w.platform){this.action=this.transition?.kind==='up'?'reach for upper divider':'airborne descent';return this.transition?.kind==='up'?{grab:true}:{};}
  if(w.state==='land'){this.action='recover from landing';return {};}
  if(this.transition){this.log('transition landed on '+w.platform.id);this.transition=null;}
  if(w.platform.solid){this.action='step off obstacle';return dirInput(Math.sign(this.goal.x-w.x)||1);}
  if(w.platform.id===this.goal.id){this.route=[];if(Math.abs(w.x-this.goal.x)<1.3){this.action='destination reached';this.completed++;this.visited.add(this.goal.id);this.log(this.action+' '+this.goal.id);this.goal=null;this.wait=0;return {};}return this.moveTo(this.goal.x);}
  const route=routeBetween(w.platform.id,this.goal.id,w);this.route=route||[];if(!route?.length){this.action='no reachable route';this.log(this.action);this.goal=null;this.wait=0;return {};}
  const e=route[0],x=clamp((e.lo+e.hi)/2,e.lo,e.hi);
  if(Math.abs(w.x-x)>=1.3)return this.moveTo(x);
  // Stop before a stationary jump so launch style does not inherit a walk.
  if(w.state==='walk'||w.state==='run'){this.action='prepare '+e.kind;return {};}
  this.transition=e;this.log(`${e.kind} ${e.from} → ${e.to}`);this.action=e.kind==='up'?'jump toward '+e.to:'climb down toward '+e.to;return e.kind==='up'?{jump:true,grab:true}:{down:true};
 }
}
const api={Navigator,routeBetween};if(typeof legacyModule!=='undefined'&&legacyModule.exports)legacyModule.exports=api;else root.SpriteNavigation=api;
})(typeof globalThis!=='undefined'?globalThis:this);

}
