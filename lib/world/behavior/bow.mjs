// Approved supplemental controller; private registry, no browser globals.
export default function install(globalThis) {
const legacyModule = undefined;
(function(root){'use strict';
class BowController{
 constructor(manifest){this.m=manifest;this.phase='idle';this.age=0;this.completed=0;this.events=[];this.status='ready';this.kind='play';}
 get active(){return this.phase!=='idle';}
 enter(phase){this.phase=phase;this.age=0;this.events.push(phase);this.status=phase;}
 start(kind='play',prepare=false){if(this.active||!['play','stretch','invite'].includes(kind))return false;this.kind=kind;this.events=[];this.enter(prepare?'prepare':'down');return true;}
 duration(clip){const c=this.m.animations[clip];return c.frames.length/c.fps;}
 get frame(){const c=this.m.animations[this.phase==='down'?'bowDown':this.phase==='up'?'bowUp':'bowWag'];if(this.phase==='hold'&&this.kind==='stretch')return 'bow5';if(!['down','hold','up'].includes(this.phase))return null;const i=Math.floor((this.age+1e-9)*c.fps);return c.frames[c.loop?i%c.frames.length:Math.min(i,c.frames.length-1)];}
 prepared(){if(this.phase==='prepare')this.enter('down');}
 tick(dt){if(!this.active||this.phase==='prepare')return false;this.age+=dt;const duration=this.phase==='hold'?(this.kind==='stretch'?1.1:2*this.duration('bowWag')):this.duration(this.phase==='down'?'bowDown':'bowUp');if(this.age+1e-9>=duration){const remainder=Math.max(0,this.age-duration);if(this.phase==='down')this.enter('hold');else if(this.phase==='hold')this.enter('up');else{this.completed++;this.enter('idle');this.status='bow complete';this.events.push('complete');return true;}this.age=remainder;}return false;}
 cancel(reason='cancelled'){if(!this.active)return false;this.enter('idle');this.status=reason;this.events.push('cancel');return true;}
}
function clearBow(x,dir,scale,obstacles,min=20,max=880){const a=x+dir*(-98)*scale,b=x+dir*149*scale;const lo=Math.min(a,b)-2,hi=Math.max(a,b)+2;return lo>=min&&hi<=max&&!obstacles.some(o=>lo<o.x+o.w&&hi>o.x);}
const api={BowController,clearBow};if(typeof legacyModule!=='undefined'&&legacyModule.exports)legacyModule.exports=api;else root.SpriteBow=api;
})(globalThis);

}
