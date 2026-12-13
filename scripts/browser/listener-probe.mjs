// Optional investigation only. Weak references avoid keeping targets/callbacks alive.
export const listenerProbe = `(()=>{
 const records=[],add=EventTarget.prototype.addEventListener,remove=EventTarget.prototype.removeEventListener;
 const capture=o=>typeof o==='boolean'?o:!!o?.capture;
 EventTarget.prototype.addEventListener=function(type,listener,options){
  const result=add.call(this,type,listener,options);
  if(listener&&(typeof listener==='object'||typeof listener==='function')){
   if(!records.some(r=>r.target.deref()===this&&r.listener.deref()===listener&&r.type===type&&r.capture===capture(options)&&!r.removed))
    records.push({target:new WeakRef(this),listener:new WeakRef(listener),type,capture:capture(options),stack:new Error().stack,removed:false});
  }return result;
 };
 EventTarget.prototype.removeEventListener=function(type,listener,options){
  const result=remove.call(this,type,listener,options);
  for(const r of records)if(r.target.deref()===this&&r.listener.deref()===listener&&r.type===type&&r.capture===capture(options))r.removed=true;
  return result;
 };
 window.__listenerRecords=records;
})()`

// Native inventory disambiguates once/signal removal from JS bookkeeping.
export const listenerInventory = `(()=>{
 const groups={},targets=new Map();let collected=0,removed=0,native=0;
 for(const r of __listenerRecords){
  if(r.removed){removed++;continue}
  const target=r.target.deref(),listener=r.listener.deref();
  if(!target||!listener){collected++;continue}
  let events=targets.get(target);if(!events){events=getEventListeners(target);targets.set(target,events)}
  if(!(events[r.type]||[]).some(e=>e.listener===listener&&e.useCapture===r.capture))continue;
  native++;const key=target.constructor.name+':'+r.type+'\\n'+r.stack;
  groups[key]=(groups[key]||0)+1;
 }
 return {records:__listenerRecords.length,removed,collected,native,groups};
})()`

// Include native/event-property/legacy listeners missed by the registration wrapper.
export const allListenerInventory = `(()=>{
 const groups={};let native=0;const types={};
 for(const target of __lifeTargets){
  types[target.constructor.name]=(types[target.constructor.name]||0)+1;
  for(const [type,list] of Object.entries(getEventListeners(target)))for(const e of list){
   native++;const key=target.constructor.name+':'+type+':'+(target instanceof Node?(target.isConnected?'connected':'detached'):'other')+':'+String(e.listener).slice(0,180);
   groups[key]=(groups[key]||0)+1;
  }
 }
 return {targets:__lifeTargets.length,native,types,groups};
})()`
