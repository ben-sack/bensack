// Approved v0.12. Only CommonJS identifiers are renamed for Next/SWC; behavior is unchanged.
export default function install(globalThis) {
const legacyModule = undefined;
/* Local weather and optional navigation intent. No physics or artwork mutation. */
(function(root){'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const W=900,GROUND=490,MAX_PARTICLES=1800;
class WeatherWorld{
 constructor(ambient,assets,scenes,{random=Math.random}={}){this.ambient=ambient;this.assets=assets;this.scenes=scenes;this.random=random;this.enabled=true;this.states={};this.settings=new Map();}
 state(scene){return this.states[scene]??=( {particles:[],splashes:[],puddles:[],snow:[],carry:new Map()} );}
 config(id){return this.settings.get(id)||{type:'none',intensity:.55};}
 set(id,type,intensity){if(!['none','rain','snow'].includes(type))throw Error('invalid weather');this.settings.set(id,{type,intensity:clamp(Number(intensity)||0,0,1)});}
 reset(scene){for(const c of this.ambient.scenes[scene]?.clouds||[])this.settings.delete(c.id);delete this.states[scene];}
 remove(scene,id){this.settings.delete(id);const s=this.state(scene);s.carry.delete(id);s.particles=s.particles.filter(p=>p.id!==id);}
 sources(scene,opts){if(!this.enabled||!opts.sky)return [];return (this.ambient.scenes[scene]?.clouds||[]).flatMap(c=>{const cfg=this.config(c.id),a=this.assets[c.name];if(cfg.type==='none'||cfg.intensity<=0||!a)return [];const v=this.ambient.visualCloud(c);return [{id:c.id,x:v.x,y:v.y,w:c.h*a.width/a.height*.82,...cfg}];});}
 slope(type){return type==='snow'?this.ambient.wind*.33:this.ambient.wind*.16;}
 shelters(scene,opts){if(!opts.trees)return [];return (this.scenes[scene]?.trees||[]).filter(a=>Math.abs(a[2]-GROUND)<24).map(([name,x,y,h])=>{const a=this.assets[name];return {name,x,y:y-h*.62,base:y,half:h*(a?.width/a?.height||.6)*.26};});}
 rawAt(scene,x,y,opts){let rain=0,snow=0;for(const c of this.sources(scene,opts)){if(y<c.y)continue;const center=c.x+(y-c.y)*this.slope(c.type);if(Math.abs(x-center)<=c.w/2){if(c.type==='rain')rain=Math.max(rain,c.intensity);else snow=Math.max(snow,c.intensity);}}return {rain,snow};}
 covered(scene,x,y,opts,type='rain'){return this.shelters(scene,opts).some(t=>y>=t.y&&Math.abs(x-(y-t.y)*this.slope(type)-t.x)<=t.half);}
 exposure(scene,x,y,opts){const r=this.rawAt(scene,x,y,opts);return {rain:this.covered(scene,x,y,opts,'rain')?0:r.rain,snow:this.covered(scene,x,y,opts,'snow')?0:r.snow};}
 tick(dt,scene,opts){if(!this.ambient.active||!this.scenes[scene])return;const s=this.state(scene),src=this.sources(scene,opts),ids=new Set(src.map(c=>c.id));const trees=this.shelters(scene,opts);if(!this.enabled||!opts.sky)s.particles=[];
  for(const c of src){let n=(s.carry.get(c.id)||0)+dt*c.intensity*(c.type==='rain'?85:23);while(n>=1){n--;if(s.particles.length<MAX_PARTICLES){const speed=c.type==='rain'?300+this.random()*100:36+this.random()*24;s.particles.push({id:c.id,type:c.type,x:c.x+(this.random()-.5)*c.w,y:c.y-3,speed,phase:this.random()*6.28,t:0,size:1+this.random()*1.5});}}s.carry.set(c.id,n);}
  for(const id of s.carry.keys())if(!ids.has(id))s.carry.delete(id);
  const alive=[];for(const p of s.particles){const oldY=p.y,oldX=p.x;p.t+=dt;p.y+=p.speed*dt;p.x+=(p.speed*this.slope(p.type)+(p.type==='snow'?Math.sin(p.t*2+p.phase)*8:0))*dt;
   if(p.x< -80||p.x>W+80||p.t>18)continue;
   if(trees.some(t=>oldY<t.y&&p.y>=t.y&&Math.abs(oldX+(p.x-oldX)*(t.y-oldY)/(p.y-oldY)-t.x)<=t.half))continue;
   if(p.y>=GROUND){if(p.x>=20&&p.x<=880){if(p.type==='rain'){if(s.splashes.length<150&&this.random()<.55)s.splashes.push({x:p.x,t:0});this.deposit(s.puddles,p.x,.017);}else this.deposit(s.snow,p.x,.018);}continue;}alive.push(p);
  }s.particles=alive;s.splashes=s.splashes.filter(p=>(p.t+=dt)<.26);for(const [list,rate] of [[s.puddles,.018],[s.snow,.009]]){for(const p of list)p.amount=Math.max(0,p.amount-rate*dt);for(let i=list.length-1;i>=0;i--)if(list[i].amount<=0)list.splice(i,1);}
 }
 deposit(list,x,amount){const bin=Math.round(x/20)*20;let p=list.find(p=>p.x===bin);if(!p){p={x:bin,amount:0};list.push(p);}p.amount=Math.min(1,p.amount+amount);}
 draw(ctx,scene,theme,opts){if(!this.enabled||!opts.sky||!this.scenes[scene])return;const s=this.state(scene),dark=theme==='dark';ctx.save();ctx.strokeStyle=dark?'#bfcbd1':'#667d89';ctx.fillStyle=dark?'#d9e1e4':'#899da8';ctx.lineWidth=.9;for(const p of s.puddles){ctx.globalAlpha=p.amount*.24;ctx.beginPath();ctx.ellipse(p.x,GROUND+2,5+p.amount*10,1+p.amount*1.4,0,0,Math.PI*2);ctx.fill();}for(const p of s.snow){ctx.globalAlpha=p.amount*.42;ctx.beginPath();ctx.ellipse(p.x,GROUND,5+p.amount*7,1+p.amount*2,0,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=.40;ctx.beginPath();for(const p of s.particles)if(p.type==='rain'){const len=p.speed*.025;ctx.moveTo(p.x-len*this.slope('rain'),p.y-len);ctx.lineTo(p.x,p.y);}ctx.stroke();ctx.globalAlpha=.67;ctx.beginPath();for(const p of s.particles)if(p.type==='snow'){ctx.moveTo(p.x+p.size*.65,p.y);ctx.arc(p.x,p.y,p.size*.65,0,Math.PI*2);}ctx.fill();ctx.globalAlpha=.33;ctx.beginPath();for(const p of s.splashes){const dx=2+p.t*13,dy=Math.sin(p.t/.26*Math.PI)*3;ctx.moveTo(p.x-dx,GROUND-dy);ctx.lineTo(p.x-1,GROUND);ctx.lineTo(p.x+dx,GROUND-dy);}ctx.stroke();ctx.restore();}
}
class ShelterController{
 constructor(weather,world,nav){this.weather=weather;this.world=world;this.nav=nav;this.clear();}
 clear(){this.scene=null;this.wet=0;this.cooldown=0;this.target=null;this.hold=0;this.origin=null;this.ownedGoal=null;this.status='exploring';}
 tick(dt,scene,opts,enabled){const w=this.world,n=this.nav,head=w.y-43;
  if(scene!==this.scene){if(this.target&&n.mode==='roam'&&n.goal===this.ownedGoal){n.goal=null;n.wait=0;}this.clear();this.scene=scene;}
  const exposure=this.weather.exposure(scene,w.x,head,opts);this.exposure=exposure;
  if(!enabled||n.mode!=='roam'||!this.weather.enabled||!opts.sky){if(this.target&&n.mode==='roam'&&n.goal===this.ownedGoal){n.goal=null;n.wait=0;}this.clear();this.scene=scene;this.exposure=exposure;return null;}
  this.cooldown=Math.max(0,this.cooldown-dt);
  if(this.target){if(n.goal&&n.goal!==this.ownedGoal){this.clear();return null;}if(!opts.trees){if(n.goal===this.ownedGoal){n.goal=null;n.wait=0;}this.clear();this.scene=scene;return null;}
   if(n.goal){this.status='seeking shelter';return null;}
   const arrived=w.platform?.id==='ground'&&Math.abs(w.x-this.target.x)<3;
   if(!arrived){this.clear();this.cooldown=4;return null;}
   this.hold+=dt;this.status='waiting under tree';const old=this.weather.rawAt(scene,this.origin.x,this.origin.y,opts);
   if(this.hold>=2&&((old.rain<.1&&old.snow<.1)||this.hold>=12)){n.log('weather: resume exploring');this.clear();this.scene=scene;this.cooldown=8;n.wait=0;return null;}return {};
  }
  this.status=exposure.rain>.15?'in rain':exposure.snow>.15?'in snow':'exploring';this.wet=exposure.rain>.15||exposure.snow>.35?this.wet+dt:0;
  if(this.wet<.4||this.cooldown>0||!w.platform||w.platform.solid||!['idle','walk','run'].includes(w.state)||n.transition||n.obstacle)return null;
  const candidates=this.weather.shelters(scene,opts).map(t=>{const x=clamp(t.x,43,857);return {...t,x,exposure:this.weather.exposure(scene,x,GROUND-43,opts)};}).filter(t=>!w.obstacles.some(o=>t.x>o.x-25&&t.x<o.x+o.w+25)&&t.exposure.rain<.1&&t.exposure.snow<.1).sort((a,b)=>Math.abs(w.x-a.x)-Math.abs(w.x-b.x));
  if(!candidates.length){this.cooldown=4;this.status='no dry shelter nearby';return null;}
  this.target=candidates[0];this.origin={x:w.x,y:head};this.hold=0;n.setGoal('ground',this.target.x);this.ownedGoal=n.goal;this.status='seeking shelter';n.log('weather: seek shelter under '+this.target.name);return null;
 }
}
const api={WeatherWorld,ShelterController};root.SpriteWeather=api;if(typeof legacyModule!=='undefined')legacyModule.exports=api;
})(globalThis);

}
