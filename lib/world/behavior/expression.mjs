// Approved supplemental controller; private registry, no browser globals.
export default function install(globalThis) {
const legacyModule = undefined;
(function(root){'use strict';
class ExpressionController {
 constructor(manifest){this.m=manifest;this.active=null;this.cooldown=0;this.completed=0;this.status='ready';}
 get frame(){return this.active?this.m.animations[this.active.name][this.active.index].frame:null;}
 request(name,facing=1){if(this.active||!this.m.animations[name])return false;this.active={name,index:0,time:0,facing:facing<0?-1:1};this.status=name;return true;}
 cancel(reason='interrupted'){if(!this.active)return null;const a=this.active;this.active=null;this.status=reason;this.cooldown=18;return a;}
 tick(dt){this.cooldown=Math.max(0,this.cooldown-dt);if(!this.active)return false;const a=this.active,c=this.m.animations[a.name];a.time+=dt;while(a.time+1e-9>=c[a.index].duration){a.time-=c[a.index].duration;if(++a.index===c.length){this.active=null;this.completed++;this.status='finished '+a.name;this.cooldown=18;return false;}}return true;}
}
class ExpressionRenderer {
 constructor(m,urls){this.m=m;this.images=urls.map(url=>{const im=new Image();im.src=url;return im;});this.ready=Promise.all(this.images.map(i=>i.decode()));}
 drawFrame(ctx,id,x,y,scale,facing,dark,graphite){const baseline=id==='stand';const f=baseline?graphite.m.frames.stand:this.m.frames[id];if(!f)return false;ctx.save();ctx.translate(x,y);ctx.scale(facing*scale,scale);ctx.drawImage((baseline?graphite.images:this.images)[dark?1:0],f.x,f.y,f.w,f.h,-f.anchor.x,-f.anchor.y,f.w,f.h);ctx.restore();return true;}
 draw(ctx,controller,w,dark,graphite){return !!controller.active&&this.drawFrame(ctx,controller.frame,w.x,w.y,w.scale,controller.active.facing,dark,graphite);}
}
root.SpriteExpression={ExpressionController,ExpressionRenderer};if(typeof legacyModule!=='undefined')legacyModule.exports=root.SpriteExpression;
})(globalThis);

}
