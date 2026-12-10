// Approved supplemental controller; private registry, no browser globals.
export default function install(globalThis) {
const legacyModule = undefined;
(function(root){'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function mouthPoint(dog,frame,mouth,scale){return {x:dog.x+(mouth.x-frame.anchor.x)*scale*dog.facing,y:dog.y+(mouth.y-frame.anchor.y)*scale};}
function clearRoute(x,target,obstacles,pad=20){return !obstacles.some(o=>{if(x>=o.x+o.w&&target>=x)return false;if(x<=o.x&&target<=x)return false;return Math.min(x,target)<o.x+o.w+pad&&Math.max(x,target)>o.x-pad;});}
function approachTarget(p,dir,frame,scale){return p.x-dir*(frame.mouth.x-frame.anchor.x)*scale;}
function grounded(p,g=490){return p?.state==='ground'&&Math.abs(p.y-(g-3))<1;}
class FetchController{constructor(){this.phase='idle';this.age=0;this.total=0;this.completed=0;this.events=[];this.status='ready';} get active(){return this.phase!=='idle';} enter(phase){this.phase=phase;this.age=0;this.status=phase;this.events.push(phase);} tick(dt){this.age+=dt;this.total+=dt;} finish(success,reason){if(success)this.completed++;this.phase='idle';this.status=reason;this.events.push(success?'complete':'cancel');}}
const api={FetchController,mouthPoint,clearRoute,approachTarget,grounded,clamp};if(typeof legacyModule!=='undefined'&&legacyModule.exports)legacyModule.exports=api;else root.SpriteFetch=api;
})(globalThis);

}
