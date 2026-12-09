const clamp=(value,min,max)=>Math.max(min,Math.min(max,value))
export const sourceX=(view,x)=>450+(x-450)*900/view.width

// Ground props retain their height; only sky actors have a vertical drag axis.
// Use the displayed anchor, including responsive rock clamping, to avoid an
// initial jump when the saved source is beyond the narrow physical corridor.
export function dragPlacement(view,anchor,delta,{rock=false,cloud=false,height=0}={}) {
  const x=rock?clamp(anchor.x+delta.x,view.minX+75,view.maxX-75):clamp(anchor.x+delta.x,-view.x,view.width-view.x)
  return {x:clamp(sourceX(view,x),rock?65:0,rock?835:900),y:cloud?clamp(anchor.y+delta.y,height,245):anchor.y}
}

export function hitScenery(point,items,selectedId='') {
  const contains=({bounds:b})=>b&&point.x>=b.x-4&&point.x<=b.x+b.w+4&&point.y>=b.y-4&&point.y<=b.y+b.h+4
  const selected=items.find(item=>item.id===selectedId)
  return selected&&contains(selected)?selected:[...items].reverse().find(contains)??null
}
