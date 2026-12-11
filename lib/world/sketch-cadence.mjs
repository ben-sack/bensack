// Timing/ordering over the approved sketch poses only. Like ReadingCadence, the
// existing world step advances this clock; rendering reads `frame` without
// consuming randomness or time.
//
// Pose roles (measured from the approved atlas, not from reading semantics):
//   sketch1  head down, pencil on the page. sketch3 is pixel-identical to it.
//   sketch2  same head, hand/pad moved: the drawing stroke.
//   sketch5  sketch1's hands with the head lifted: considering, or the
//            transition into and out of an outward look.
//   sketch4  head up, pencil lifted, pad tilted: looking outward.
// Every scheduled run begins from sketch1 and ends on sketch1, so sketch2 only
// neighbours sketch1 and sketch4 is always bracketed by sketch5.
export const SKETCH_POSES=Object.freeze(['sketch1','sketch2','sketch4','sketch5'])

export class SketchCadence {
  constructor({random=Math.random}={}){
    this.random=random;this.elapsed=0;this.age=0;this.lastLook=0;this.lastLift=0
    this.strokes=0;this.pauses=0;this.glances=0;this.queue=[];this.history=[]
    this.enter({frame:'sketch1',phase:'settling in',duration:this.between(.8,2)})
  }
  between(a,b){return a+(b-a)*this.random()}
  enter(segment){
    this.current=segment
    if(segment.frame==='sketch2')this.strokes++
    if(segment.phase==='considering'){this.pauses++;this.lastLift=this.elapsed}
    if(segment.frame==='sketch4'){this.glances++;this.lastLook=this.lastLift=this.elapsed}
    this.history.push({t:this.elapsed,...segment});if(this.history.length>16)this.history.shift()
  }
  // A passage of small strokes at its own tempo, ending with the pencil resting.
  passage(){
    const strokes=2+Math.floor(this.random()*6),tempo=this.between(.32,.7),run=[]
    for(let i=0;i<strokes;i++){
      const shading=this.random()<.12
      run.push({frame:'sketch2',phase:shading?'shading':'drawing',duration:shading?this.between(1,2.4):tempo*this.between(.7,1.4)})
      run.push({frame:'sketch1',phase:'drawing',duration:tempo*this.between(.7,1.4)})
    }
    run[run.length-1]={frame:'sketch1',phase:'pencil resting',duration:this.random()<.15?this.between(3,7):this.between(.6,2.6)}
    return run
  }
  schedule(){
    const since=this.elapsed-this.lastLook,lift=this.elapsed-this.lastLift
    if(since>40&&this.random()<.06+Math.min(.18,(since-40)/400))this.queue=[
      {frame:'sketch5',phase:'looking up',duration:this.between(.3,.6)},
      {frame:'sketch4',phase:'observing',duration:this.random()<.12?this.between(5,9):this.between(1.6,4.5)},
      {frame:'sketch5',phase:'returning to page',duration:this.between(.25,.5)},
      {frame:'sketch1',phase:'studying page',duration:this.between(1,3.5)},
    ]
    else{
      const roll=this.random()
      if(lift>20&&roll<.1)this.queue=[
        {frame:'sketch5',phase:'considering',duration:this.between(1.2,3.5)},
        {frame:'sketch1',phase:'studying page',duration:this.between(.6,2)},
      ]
      else if(roll<.26)this.queue=[{frame:'sketch1',phase:'studying page',duration:this.random()<.12?this.between(10,18):this.between(3,9)}]
      else this.queue=this.passage()
    }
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
  snapshot(){return {activity:'sketch',frame:this.frame,phase:this.current.phase,time:this.elapsed+this.age,heldFor:this.age,duration:this.current.duration,strokes:this.strokes,pauses:this.pauses,glances:this.glances,queued:this.queue.length,history:this.history.slice()}}
}
