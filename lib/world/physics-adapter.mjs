// The only movement compatibility boundary around the frozen 900x530 lab.
// Home supplies a viewport corridor; documents supply pre-certified DOM paths.
export function createPhysicsWorld(Physics,manifest,{horizontalBounds,document=false,standingHeight=56}={}) {
  const world=new Physics.World(manifest),nativeMove=world.moveX
  world.autoGrab=false;world.scale=standingHeight/manifest.nominalStandingHeight
  if(document)world.moveX=function(dx){this.x+=dx;return Math.abs(dx)}
  else if(horizontalBounds)world.moveX=function(dx,y){
    const start=this.x;nativeMove.call(this,dx,y)
    const [left,right]=horizontalBounds();this.x=Math.max(left,Math.min(right,this.x))
    return Math.abs(this.x-start)
  }
  return world
}
