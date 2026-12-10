// Defaults reproduce the approved clips; autonomy is opt-in and session-local.
export const BOW_ACTIONS=Object.freeze({playBow:'play',dogStretch:'stretch',inviteFetch:'invite'})
const defaults={
  timing:{lowerFps:10,riseFps:10,wagFps:32,playHoldSeconds:1.5,stretchHoldSeconds:1.1},
  autonomy:{playPerMinute:0,invitePerMinute:0,afterWakeStretchChance:0,cooldownSeconds:0},
}
export function bowSettings(patch={},current=defaults){
  const result={timing:{...current.timing},autonomy:{...current.autonomy}}
  const limits={lowerFps:[1,60],riseFps:[1,60],wagFps:[1,60],playHoldSeconds:[0,30],stretchHoldSeconds:[0,30],playPerMinute:[0,60],invitePerMinute:[0,60],afterWakeStretchChance:[0,1],cooldownSeconds:[0,3600]}
  for(const group of ['timing','autonomy'])for(const key of Object.keys(result[group]))if(key in (patch[group]||{})){
    const value=patch[group][key]
    if(typeof value!=='number'||!Number.isFinite(value))throw Error('Invalid bow setting: '+key)
    result[group][key]=Math.max(limits[key][0],Math.min(limits[key][1],value))
  }
  return result
}
export function configuredBow(Controller,manifest,timing){
  // Metadata is derived per action. Approved manifest/artwork remain unchanged.
  const m={...manifest,animations:{...manifest.animations,
    bowDown:{...manifest.animations.bowDown,fps:timing.lowerFps},
    bowUp:{...manifest.animations.bowUp,fps:timing.riseFps},
    bowWag:{...manifest.animations.bowWag,fps:timing.wagFps},
  }}
  const controller=new Controller(m),tick=controller.tick.bind(controller)
  controller.tick=dt=>{
    if(controller.phase!=='hold')return tick(dt)
    controller.age+=dt
    const duration=controller.kind==='stretch'?timing.stretchHoldSeconds:timing.playHoldSeconds
    if(controller.age+1e-9>=duration){const remainder=Math.max(0,controller.age-duration);controller.enter('up');controller.age=remainder}
    return false
  }
  return controller
}
export class BowPolicy{
  constructor(settings={},random=Math.random){this.settings=bowSettings(settings);this.random=random;this.remaining=0}
  configure(patch){this.settings=bowSettings(patch,this.settings);return bowSettings({},this.settings)}
  get enabled(){const a=this.settings.autonomy;return a.playPerMinute>0||a.invitePerMinute>0||a.afterWakeStretchChance>0}
  choose(dt,woke,eligible){
    this.remaining=Math.max(0,this.remaining-dt)
    if(!eligible||this.remaining>0)return null
    const a=this.settings.autonomy
    let action=null
    if(woke&&a.afterWakeStretchChance>0&&this.random()<a.afterWakeStretchChance)action='dogStretch'
    else{
      const total=a.playPerMinute+a.invitePerMinute
      if(total>0&&this.random()<1-Math.exp(-total*dt/60))action=this.random()*total<a.playPerMinute?'playBow':'inviteFetch'
    }
    if(action)this.remaining=a.cooldownSeconds
    return action
  }
}
