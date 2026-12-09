// Approved v0.12. Only CommonJS identifiers are renamed for Next/SWC; behavior is unchanged.
export default function install(globalThis) {
const legacyModule = undefined;
/* Remastered renderer. Simulation remains authoritative; candidate poses are selected by distance, velocity, or normalized action progress. */
(function(root){'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
class GraphiteRenderer {
 constructor(m,urls){this.m=m;this.images=urls.map(url=>{const im=new Image();im.src=url;return im});this.ready=Promise.all(this.images.map(i=>i.decode()));}
 selection(w,a){const name=a.active?a.name:(w.state==='hang'&&w.hangMoving?'hangTraverse':w.clipName()),c=this.m.animations[name];if(!c)return null;let i;
 if(!a.active&&(name==='walk'||name==='run'||name==='hangTraverse'))i=Math.floor((name==='hangTraverse'?w.hangDistance:w.distance)/(c.stride*w.scale)*c.frames.length+1e-8);
 else if(a.active){const old=a.clip(),duration=old.frames.length/old.fps;i=Math.floor(Math.min(1,a.time/duration)*c.frames.length);if(c.loop)i=Math.floor(a.time*c.fps+1e-8);}
 else if(w.state==='jump')i=Math.floor(clamp(1+w.vy/410,0,1)*c.frames.length);
 else if(w.state==='fall'&&w.fallOrigin==='jump'&&w.jumpStyle!=='stationary')i=Math.floor(clamp(w.vy/410,0,1)*c.frames.length);
 else if(['climbUp','climbDown','land'].includes(name)){const old=w.clip();i=Math.floor(clamp(w.elapsed/(old.frames.length/old.fps),0,1)*c.frames.length);}
 else if(name==='hang')i=w.frameIndex();
 else i=Math.floor(w.elapsed*c.fps+1e-8);
 i=c.loop?i%c.frames.length:Math.min(i,c.frames.length-1);return {name,id:c.frames[i],index:i,frame:this.m.frames[c.frames[i]],offsetY:c.visualOffsetsY?.[i]||0};}
 draw(ctx,w,a,dark){const sel=this.selection(w,a);if(!sel)return false;const f=sel.frame;ctx.save();ctx.translate(w.x,w.y+sel.offsetY*w.scale);ctx.scale(w.facing*w.scale,w.scale);ctx.drawImage(this.images[dark?1:0],f.x,f.y,f.w,f.h,-f.anchor.x,-f.anchor.y,f.w,f.h);ctx.restore();return true;}
}
root.GraphiteRenderer=GraphiteRenderer;if(typeof legacyModule!=='undefined')legacyModule.exports={GraphiteRenderer};})(globalThis);

}
