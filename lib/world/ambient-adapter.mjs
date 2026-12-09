// Preserve v0.12 rates/poses while moving horizontal wrap and drag limits to the
// actual viewport. Otherwise a cloud near the edge can jump at logical x=900.
export function adaptAmbient(model, getView) {
  const tick = model.tick.bind(model), move = model.moveCloud.bind(model)
  model.moveCloud = (scene, id, x, y) => {
    move(scene, id, x, y)
    const cloud = model.getCloud(scene, id), view = getView()
    if (cloud) cloud.x = Math.max(-view.x, Math.min(view.width - view.x, x))
  }
  model.tick = (dt, scene, opts) => {
    const actors = model.scenes[scene]
    if (!model.active || !actors) { tick(dt, scene, opts); return }
    const clouds = actors.clouds.map(c => c.x), birds = actors.birds.map(b => b.x)
    tick(dt, scene, opts)
    const view = getView(), left = -view.x, right = view.width - view.x
    if (opts.sky) actors.clouds.forEach((c, index) => {
      if (c.id === model.drag?.id) return
      c.x = clouds[index] + c.rate * model.wind * dt
      if (c.x > right + 100) c.x = left - 100
    })
    if (opts.birds) actors.birds.forEach((b, index) => {
      b.x = birds[index] + b.speed * b.direction * dt
      if (b.x > right + 40) b.x = left - 40
      if (b.x < left - 40) b.x = right + 40
    })
  }
  return model
}
