// Approved v0.12. Only CommonJS identifiers are renamed for Next/SWC; behavior is unchanged.
export default function install(globalThis) {
const legacyModule = undefined;
/* Relaxation poses are a visual/activity layer over grounded physics. */
(function(root){'use strict';
class Relaxation {
 constructor(manifest){this.m=manifest;this.reset();}
 reset(){this.name=null;this.time=0;this.wait=0;this.queue=[];this.petPending=false;this.status='ready';}
 get active(){return this.name!==null;}
 clip(){return this.m.animations[this.name];}
 frame(){const c=this.clip();if(!c)return null;let i=Math.floor(this.time*c.fps+1e-7);i=c.loop?i%c.frames.length:Math.min(i,c.frames.length-1);return this.m.frames[c.frames[i]];}
 play(names){this.queue=names.slice(1);this.name=names[0];this.time=0;this.wait=0;this.status=this.name;this.petPending=this.name==='petDog';}
 request(name,w,dog){if(!w.platform||w.platform.solid||!['idle','walk','run'].includes(w.state)){this.status='stand on a surface first';return false;}
 const ground=w.platform.id==='ground';const onLedge=!ground;
 if(name==='wake'){if(!this.active)return false;if(this.name.startsWith('ledge'))this.play(['ledgeStandUp']);else if(['groundSit','groundSitHold'].includes(this.name))this.play(['groundStandUp']);else if(['lieDown','lieIdle','sleep','wakeUp'].includes(this.name))this.play(['wakeUp']);else this.reset();return true;}
 if(name==='ledge'){if(!onLedge){this.status='use a Work divider for ledge sitting';return false;}this.play(['ledgeSitDown','ledgeDangle']);return true;}
 if(name==='sit'&&ground){this.play(['groundSit','groundSitHold']);return true;}
 if(name==='rest'&&ground){this.play(['groundSit','lieDown','lieIdle']);return true;}
 if(name==='sleep'&&ground){this.play(this.name==='lieIdle'?['sleep']:['groundSit','lieDown','sleep']);return true;}
 if(name==='pet'&&ground&&dog?.enabled&&Math.abs(dog.x-w.x)>=13&&Math.abs(dog.x-w.x)<=60&&Math.abs(dog.y-w.y)<5){w.facing=Math.sign(dog.x-w.x)||w.facing;this.play(['petDog']);return true;}
 this.status=name==='pet'?'call the dog closer first':'ground activity only';return false;}
 tick(dt,w,dog){if(!this.active)return false;if(!w.platform||w.platform.solid){this.reset();return false;}this.time+=dt;const c=this.clip();if(this.petPending&&this.name==='petDog'&&this.time>=3/c.fps){dog.pet();this.petPending=false;}
 if(!c.loop&&this.time+1e-8>=c.frames.length/c.fps){if(this.queue.length){this.name=this.queue.shift();this.time=0;this.status=this.name;}else{this.reset();return false;}}
 return true;}
}
class RelaxationRenderer{constructor(m,urls){this.m=m;this.images=[new Image(),new Image()];this.images[0].src=urls.light;this.images[1].src=urls.dark;this.ready=Promise.all(this.images.map(i=>i.decode()));}draw(ctx,activity,w,dark){const f=activity.frame();if(!f)return false;ctx.save();ctx.translate(w.x,w.y);ctx.scale(w.facing*w.scale,w.scale);ctx.drawImage(this.images[dark?1:0],f.x,f.y,f.w,f.h,-f.anchor.x,-f.anchor.y,f.w,f.h);ctx.restore();return true;}}
const api={Relaxation,RelaxationRenderer};root.SpriteRelaxation=api;if(typeof legacyModule!=='undefined')legacyModule.exports=api;
})(globalThis);

}
