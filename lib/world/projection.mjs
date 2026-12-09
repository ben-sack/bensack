// One logical unit = one CSS px. Only the camera translates; actors never stretch.
export function projection(width, height) {
  const x = width / 2 - 450
  const y = height * .88 - 490
  const minX = Math.max(20, 24 - x)
  const maxX = Math.min(880, width - 24 - x)
  return {
    width, height, x, y, minX, maxX,
    screen: (px, py) => ({ x: px + x, y: py + y }),
    world: (px, py) => ({ x: px - x, y: py - y }),
    sceneryX: px => 450 + (px - 450) * width / 900,
  }
}

export function groundGeometry(view, rockGeometry) {
  const ground = { id: 'ground', x: view.minX, y: 490, w: view.maxX - view.minX }
  const obstacles = rockGeometry.filter(o => o.x >= view.minX + 25 && o.x + o.w <= view.maxX - 25)
  return { ground, obstacles, platforms: [ground, ...obstacles.map(o => ({ ...o, solid: true }))] }
}

export function canvasSize(width, height, dpr) {
  const ratio = Math.min(dpr || 1, 2)
  return { width: Math.round(width * ratio), height: Math.round(height * ratio), ratio }
}
