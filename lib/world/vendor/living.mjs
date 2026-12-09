// Approved v0.12. Only CommonJS identifiers are renamed for Next/SWC; behavior is unchanged.
export default function install(globalThis) {
const legacyModule = undefined;
/* Semantic ground destinations and activity-based autonomy. No position writes. */
(function(root){'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function interactionPoints(scenes,scene,opts,world){
 const config=scenes[scene];if(!config)return [];
 const ground=world.platforms.find(p=>p.id==='ground');if(!ground)return [];
 const safe=(x,space=28)=>x>=ground.x+space&&x<=ground.x+ground.w-space&&!world.obstacles.some(o=>x>o.x-space&&x<o.x+o.w+space);
 const points=[];
 for(const [i,t] of (opts.trees?config.trees:[]).entries()){
  const [asset,x,y]=t;if(Math.abs(y-ground.y)>24)continue;
  for(const [side,dx] of [['left',-22],['right',22]])if(safe(x+dx,48))points.push({id:`tree-${i}-${side}`,asset,x:x+dx,y:ground.y,types:['sit','rest','sleep','view'],label:'beneath '+asset.replaceAll('-',' '),source:{layer:'trees',index:i,side}});
 }
 for(const [i,t] of (opts.ground?config.ground:[]).entries()){
  const [asset,x,y]=t;if(Math.abs(y-ground.y)>24||!safe(x+25,40))continue;
  points.push({id:`detail-${i}`,asset,x:x+25,y:ground.y,types:['sit','view'],label:'beside '+asset,source:{layer:'ground',index:i}});
 }
 for(const x of [100,260,420,580,690,840])if(safe(x,48))points.push({id:`open-${x}`,asset:null,x,y:ground.y,types:['explore','view','sit','rest','sleep'],label:'open meadow',source:null});
 return points;
}
class LivingController{
 constructor(world,nav,activity,dog,weather,scenes,{random=Math.random}={}){Object.assign(this,{world,nav,activity,dog,weather,scenes,random});this.completed={};this.reset();}
 reset(){this.scene=null;this.plan=null;this.ownedGoal=null;this.ownActivity=false;this.phase='choose';this.wait=0;this.age=0;this.cooldowns={};this.lastPoint=null;this.lastKind=null;this.status='ready';this.events=[];}
 log(msg){this.status=msg;this.events.push({t:this.world.time,msg});if(this.events.length>12)this.events.shift();this.nav.log('living: '+msg);}
 cancel({wake=false}={}){if(this.ownedGoal&&this.nav.goal===this.ownedGoal){this.nav.goal=null;this.nav.wait=0;this.nav.transition=null;this.nav.obstacle=null;this.nav.route=[];}this.plan=null;this.ownedGoal=null;this.age=0;this.wait=0;this.phase='choose';if(this.ownActivity&&this.activity.active){if(wake)this.activity.request('wake',this.world,this.dog);else this.activity.reset();}this.ownActivity=false;}
 points(scene,opts){return interactionPoints(this.scenes,scene,opts,this.world);}
 dry(scene,x,opts){const e=this.weather.exposure(scene,x,this.world.y-43,opts);return e.rain<.15&&e.snow<.35;}
 choose(scene,opts,pace){const w=this.world,d=this.dog;const weights=pace==='quiet'?{explore:1,view:2,sit:4,rest:4,sleep:3,pet:2}:pace==='active'?{explore:6,view:2,sit:1,rest:1,sleep:.3,pet:2}:{explore:3,view:2,sit:3,rest:2,sleep:1.5,pet:2};const candidates=[];
 for(const point of this.points(scene,opts)){if(!this.dry(scene,point.x,opts))continue;for(const kind of point.types){if((this.cooldowns[kind]||0)>0)continue;if(kind==='explore'&&Math.abs(point.x-w.x)<65)continue;let score=weights[kind]*(point.source?.layer==='trees'&&['rest','sleep','sit'].includes(kind)?1.7:1)*(point.id===this.lastPoint?.id? .25:1);if(kind===this.lastKind)score*=.2;score*=1/(1+Math.abs(point.x-w.x)/420);candidates.push({kind,point,score});}}
 if(d.enabled&&!d.shelter&&!d.hop&&Math.abs(d.y-w.y)<5&&Math.abs(d.x-w.x)>=13&&Math.abs(d.x-w.x)<=60&&(this.cooldowns.pet||0)<=0&&this.dry(scene,w.x,opts))candidates.push({kind:'pet',point:{id:'companion',x:w.x,y:w.y,label:'Labrador'},score:weights.pet*3});
 if(!candidates.length)return null;const counts={};for(const c of candidates)counts[c.kind]=(counts[c.kind]||0)+1;for(const c of candidates)c.score/=counts[c.kind];let pick=this.random()*candidates.reduce((s,c)=>s+c.score,0);return candidates.find(c=>(pick-=c.score)<=0)||candidates.at(-1);}
 finish(){const kind=this.plan?.kind;if(kind){this.completed[kind]=(this.completed[kind]||0)+1;this.cooldowns[kind]=kind==='sleep'?45:kind==='pet'?25:10;this.lastPoint=this.plan.point;this.lastKind=kind;this.log('finished '+kind);}this.plan=null;this.ownedGoal=null;this.ownActivity=false;this.phase='pause';this.wait=1.5+this.random()*2.5;this.age=0;}
 // Return true to hold navigator input; false lets the standard navigator run.
 tick(dt,scene,opts,{enabled=true,pace='balanced',weatherPriority=false}={}){
  const w=this.world,n=this.nav,a=this.activity;
  if(!enabled||n.mode!=='roam'){if(this.plan||this.ownActivity)this.cancel();this.status='manual / destination';return false;}
  for(const k in this.cooldowns)this.cooldowns[k]=Math.max(0,this.cooldowns[k]-dt);
  if(scene!==this.scene){this.cancel();this.scene=scene;this.cooldowns={};this.lastKind=null;this.lastPoint=null;}
  if(weatherPriority){if(this.plan||this.ownActivity){this.cancel({wake:true});this.log('weather takes priority');}return false;}
  if(this.plan&&this.plan.point.source&&!this.points(scene,opts).some(p=>p.id===this.plan.point.id)){this.cancel({wake:true});this.log('resting spot no longer available');return true;}
  if(a.active&&!this.ownActivity)return true; // finish an externally started wake transition
  if(this.ownActivity){if(!a.active){this.finish();return true;}this.age+=dt;if(this.phase==='perform'&&this.age>=this.plan.duration){if(a.request('wake',w,this.dog)){this.phase='wake';this.log('get up and continue');}else {a.reset();this.finish();}}return true;}
  if(this.phase==='pause'){this.wait-=dt;if(this.wait>0)return true;this.phase='choose';}
  if(this.plan){this.age+=dt;if(this.age>45||(n.goal&&n.goal!==this.ownedGoal)){this.cancel();return false;}if(n.goal)return false;
   if(w.platform?.id!=='ground'||Math.abs(w.x-this.plan.point.x)>3){this.cancel();return true;}
   if(w.state!=='idle')return true;
   const kind=this.plan.kind;if(kind==='explore'||kind==='view'){this.phase='perform';this.age=0;this.wait=kind==='view'?4:1;this.finish();this.wait+=kind==='view'?4:0;return true;}
   if(!this.dry(scene,w.x,opts)||!a.request(kind,w,this.dog)){this.finish();return true;}this.ownActivity=true;this.phase='perform';this.age=0;this.log(kind+' '+this.plan.point.label);return true;
  }
  if(n.goal)return false; // e.g. weather recovery
  if(w.platform?.id!=='ground'||w.state!=='idle')return true;
  const chosen=this.choose(scene,opts,pace);if(!chosen){this.phase='pause';this.wait=3;return true;}
  const durations={sit:9,rest:12,sleep:18,pet:4,explore:0,view:0};this.plan={...chosen,duration:durations[chosen.kind]+(pace==='quiet'?5:0)};this.phase='travel';this.age=0;
  n.setGoal('ground',chosen.point.x);this.ownedGoal=n.goal;this.log('heading to '+chosen.point.label+' · '+chosen.kind);return false;
 }
}
const api={LivingController,interactionPoints};root.SpriteLiving=api;if(typeof legacyModule!=='undefined')legacyModule.exports=api;
})(globalThis);

}
