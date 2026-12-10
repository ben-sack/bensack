// Approved supplemental controller; private registry, no browser globals.
export default function install(globalThis) {
const legacyModule = undefined;
(function(root){'use strict';
// Motion is deliberately kinematic while a hand contact is held. The ordinary
// physics loop owns approach, and gets control back on release/interruption.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function allowedDelta(o,others,requested,min=65,max=835){let d=requested;const dir=Math.sign(d);if(!dir)return 0;d=dir*Math.max(0,Math.min(Math.abs(d),dir>0?max-o.center:o.center-min));for(const b of others){if(b.id===o.id)continue;if(o.x<b.x+b.w+8&&o.x+o.w>b.x-8)return 0;if(dir>0&&b.x>=o.x+o.w)d=Math.min(d,Math.max(0,b.x-o.x-o.w-8));if(dir<0&&b.x+b.w<=o.x)d=Math.max(d,Math.min(0,b.x+b.w+8-o.x));}return d;}
class ManipulationController{
 constructor(m){this.m=m;this.active=null;this.status='ready';this.completed=0;}
 start(kind,index,dir,weight){if(this.active||!['push','pull'].includes(kind))return false;this.active={kind,index,dir,weight,phase:'approach',time:0,total:0,moved:0,frame:null,blocked:false};this.status='approaching';return true;}
 cancel(reason='interrupted'){const p=this.active;this.active=null;this.status=reason;return p;}
 advance(dt,move){const p=this.active;if(!p)return false;p.time+=dt;p.total+=dt;const k=p.kind;if(p.phase==='approach')return true;
 if(p.phase==='reach'){p.frame=k+(p.time<.18?1:2);if(p.time>=.42){p.phase='move';p.time=0;}return true;}
 if(p.phase==='move'){const loop=this.m.clips[k+'Walk'];p.frame=p.blocked||p.weight==='heavy'?k+'3':loop[Math.floor(p.time/.23)%loop.length];const speed={light:24,medium:12,heavy:0}[p.weight]??12;const d=move((k==='push'?p.dir:-p.dir)*speed*dt);p.moved+=Math.abs(d);if(speed===0||Math.abs(d)<speed*dt*.4)p.blocked=true;if(p.time>=(p.blocked?1.15:2.8)){p.phase='release';p.time=0;}return true;}
 if(p.phase==='release'){p.frame=k+(p.time<.2?2:p.time<.4?1:0);if(p.time>=.6){this.completed++;this.cancel(p.blocked?'too heavy / blocked':'finished '+k);return false;}return true;}return true;
 }
}
function contactRoot(hand,contactX,dir,scale){return contactX-dir*hand.x*scale;}
root.SpriteManipulation={ManipulationController,allowedDelta,contactRoot};if(typeof legacyModule!=='undefined')legacyModule.exports=root.SpriteManipulation;
})(globalThis);

}
