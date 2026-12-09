// The Labrador occupies the foreground ground plane, in front of scenery props.
// Human colliders must not become dog hurdles: the approved dog has no jump art.
export function groundedCompanion(dog, getView) {
  dog.obstacles = []
  dog.safe = x => {
    const view = getView()
    return Math.max(Math.max(43, view.minX + 27), Math.min(Math.min(857, view.maxX - 27), x))
  }
  return dog
}
