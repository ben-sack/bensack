// Each design has a single geometry, including its rolling wheels. A moving
// vehicle always occupies slot zero. Parked instances only change on entering
// or leaving the comparison lineup. The view owns all meshes and disposal.
import { Color, InstancedBufferAttribute, Matrix4, BufferAttribute } from 'three'
import { bays, movingCars, traffic } from './life.mjs'
import { buildVehicle, designs } from './vehicles.mjs'

export function installFleet(makeMesh, lineup) {
  const transform = new Matrix4(), color = new Color()
  const groups = Object.entries(designs).map(([kind,design])=>{
    const moving = movingCars.find(c=>c.kind===kind)
    const stalls = bays.filter(c=>c.kind===kind)
    const slots = moving ? [moving,...stalls] : stalls
    const study = lineup?.cars.find(([id])=>id===kind)?.[1]
    const data = buildVehicle(kind)
    const mesh = makeMesh(data,slots.length)
    mesh.name = kind
    const spin = new InstancedBufferAttribute(new Float32Array(slots.length),1)
    mesh.geometry.setAttribute('spin',spin)
    mesh.geometry.setAttribute('hub',new BufferAttribute(data.hub,2))

    function park(i,pose,paint) {
      mesh.setMatrixAt(i, transform.makeRotationY(pose.yaw).setPosition(pose.x,pose.y,pose.z))
      mesh.setColorAt(i,color.fromArray(paint.color))
    }
    function fill(review) {
      mesh.count = review ? Number(!!study) : slots.length
      if (review) {
        if (study) park(0,study,design.paint)
        spin.setX(0,0)
      } else slots.forEach((s,i)=>park(i,i===0 && moving ? traffic[s.path](0) : s,s.paint))
      spin.needsUpdate = mesh.instanceColor.needsUpdate = mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
    fill(false)
    return {mesh,moving,fill,spin,design}
  })
  let reviewing = false
  return (time,review,warm)=>{
    for (const {mesh,moving,fill,spin,design} of groups) {
      if (review!==reviewing) fill(review)
      mesh.frustumCulled = !warm
      if (review || !moving) continue
      const p = traffic[moving.path](time(moving.path))
      mesh.setMatrixAt(0,transform.makeRotationY(p.yaw).setPosition(p.x,p.y,p.z))
      spin.setX(0,p.distance/design.tyre%(2*Math.PI))
      spin.needsUpdate = mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
    reviewing = review
  }
}
