// Approved supplemental controller; private registry, no browser globals.
export default function install(globalThis) {
const legacyModule = undefined;
(function(root){'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const DUR={pickup:[.12,.20,.19,.25,.24,.13],place:[.12,.24,.25,.20,.20,.12],throw:[.13,.20,.23,.13,.24,.18]};
const FRAMES={pickup:['pickup0','pickup1','pickup2','pickup3','pickup4','carryIdle'],place:['carryIdle','pickup4','pickup3','pickup2','pickup1','pickup0'],throw:['carryIdle','throw1','throw2','throw3','throw4','throw5']};
const HAND={pickup2:{x:20,y:-7},pickup3:{x:15,y:-5},pickup4:{x:20,y:-37},carryIdle:{x:16,y:-55},carryWalk0:{x:14,y:-55},carryWalk1:{x:11,y:-55},carryWalk2:{x:16,y:-55},carryWalk3:{x:13,y:-55},carryWalk4:{x:13,y:-55},carryWalk5:{x:15,y:-55},throw1:{x:-22,y:-75},throw2:{x:-34,y:-92},throw3:{x:48,y:-99}};
function point(frame,w){const h=HAND[frame];return h?{x:w.x+h.x*w.scale*w.facing,y:w.y+h.y*w.scale}:null;}
function newProp(kind,x,ground=490){return {kind,x,y:ground-3,angle:0,vx:0,vy:0,state:'ground',bounces:0};}
function launch(p,pt,dir){Object.assign(p,pt,{state:'flight',vx:dir*220,vy:-180,angle:0,bounces:0});}
function tickProp(p,dt,obstacles=[],ground=490){if(p.state!=='flight')return;const r=3,px=p.x,py=p.y;p.vy+=390*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.angle+=p.vx*.035*dt;
 if(p.x<23||p.x>877){p.x=clamp(p.x,23,877);p.vx*=-.35;}
 for(const o of obstacles){if(p.y+r>o.y&&p.y-r<o.bottom){if(px<=o.x-r&&p.x>o.x-r){p.x=o.x-r;p.vx=-Math.abs(p.vx)*.35;}else if(px>=o.x+o.w+r&&p.x<o.x+o.w+r){p.x=o.x+o.w+r;p.vx=Math.abs(p.vx)*.35;}}}
 let floor=ground;for(const o of obstacles)if(p.x>o.x-r&&p.x<o.x+o.w+r&&py+r<=o.y+.01&&p.y+r>=o.y&&p.vy>=0)floor=Math.min(floor,o.y);
 if(p.y+r>=floor&&p.vy>=0){p.y=floor-r;if(floor<ground||p.bounces>=2||Math.abs(p.vy)<38){p.state='ground';p.vx=p.vy=0;p.angle=0;}else{p.bounces++;p.vy*=-.27;p.vx*=.48;}}
}
class HandlingController{
 constructor(){this.active=null;this.prop=null;this.status='place a stick or pebble';this.events=[];}
 start(kind,dir){if(!FRAMES[kind])return false;this.active={kind,dir,index:0,time:0};this.status=kind;return true;}
 get frame(){return this.active?FRAMES[this.active.kind][this.active.index]:null;}
 advance(dt,onFrame){const a=this.active;if(!a)return false;a.time+=dt;while(a.time+1e-9>=DUR[a.kind][a.index]){a.time-=DUR[a.kind][a.index];if(++a.index===FRAMES[a.kind].length){this.active=null;this.status='finished '+a.kind;return false;}onFrame?.(FRAMES[a.kind][a.index],a);}return true;}
}
const api={HandlingController,HAND,FRAMES,DUR,point,newProp,launch,tickProp};if(typeof legacyModule!=='undefined'&&legacyModule.exports)legacyModule.exports=api;else root.SpriteHandling=api;
})(globalThis);

}
