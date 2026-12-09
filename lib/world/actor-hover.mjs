import occupied from './actor-bounds.mjs'

// Bounds were derived once from the approved light/dark atlas alpha, excluding
// transparent frame padding. No browser pixel reads or artwork changes.
export function actorBounds(name,id,frame,actor,scale=actor.scale,offsetY=0) {
  const b=occupied[name]?.[id]
  if(!b)return null
  const left=(b[0]-frame.anchor.x)*scale,right=(b[2]-frame.anchor.x)*scale
  return {name,x:actor.x+(actor.facing<0?-right:left),y:actor.y+(b[1]-frame.anchor.y+offsetY)*scale,
    w:right-left,h:(b[3]-b[1])*scale}
}

export function hoverActor(point,actors) {
  if(!point)return null
  return actors.find(b=>b&&point.x>=b.x-3&&point.x<=b.x+b.w+3&&point.y>=b.y-3&&point.y<=b.y+b.h+3)??null
}
