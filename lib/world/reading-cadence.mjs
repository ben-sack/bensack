// Timing/ordering over approved poses only. The existing world step advances
// this clock; rendering reads frame without consuming randomness or time.
export class ReadingCadence {
  constructor({random=Math.random}={}){
    this.random=random;this.elapsed=0;this.age=0;this.lastLook=0;this.turns=0;this.glances=0;this.queue=[];this.history=[]
    this.enter({frame:'read1',phase:'reading',duration:this.hold()})
  }
  between(a,b){return a+(b-a)*this.random()}
  hold(){return this.random()<.12?this.between(25,45):this.between(6,18)}
  enter(segment){
    this.current=segment
    if(segment.frame==='read3')this.turns++
    if(segment.frame==='read4'){this.glances++;this.lastLook=this.elapsed}
    this.history.push({t:this.elapsed,...segment});if(this.history.length>16)this.history.shift()
  }
  schedule(){
    const roll=this.random(),since=this.elapsed-this.lastLook
    const glance=since>30&&roll<.08+Math.min(.24,(since-30)/300)
    if(glance)this.queue=[
      {frame:'read5',phase:'looking up',duration:this.between(.25,.5)},
      {frame:'read4',phase:'observing',duration:this.random()<.12?this.between(5,8):this.between(1.4,4.5)},
      {frame:'read5',phase:'returning to book',duration:this.between(.2,.4)},
      {frame:'read2',phase:'reading',duration:this.hold()},
    ]
    else if(roll<.62)this.queue=[
      {frame:'read2',phase:'preparing page',duration:this.between(.15,.3)},
      {frame:'read3',phase:'turning page',duration:this.between(.35,.7)},
      {frame:'read2',phase:'reading',duration:this.hold()},
    ]
    else this.queue=[{frame:this.random()<.5?'read1':'read2',phase:'reading',duration:this.hold()}]
  }
  tick(dt){
    this.age+=dt
    while(this.age+1e-9>=this.current.duration){
      this.age=Math.max(0,this.age-this.current.duration);this.elapsed+=this.current.duration
      if(!this.queue.length)this.schedule()
      this.enter(this.queue.shift())
    }
  }
  get frame(){return this.current.frame}
  snapshot(){return {frame:this.frame,phase:this.current.phase,time:this.elapsed+this.age,heldFor:this.age,duration:this.current.duration,turns:this.turns,glances:this.glances,history:this.history.slice()}}
}
