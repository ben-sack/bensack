// Serve only the two native rectangles needed for this review. No derivative
// files, full atlases or client-side manifest parsing on Home.
export default async function handler(req, res) {
  const scene = req.query.scene
  if (process.env.NODE_ENV !== 'development' || (scene !== 'coastal' && scene !== 'alpine')) {
    res.status(404).end()
    return
  }
  const { parkedFrame } = await import('../../../scripts/explore-cue-sprite.mjs')
  const { layout, data } = parkedFrame(scene)
  res.setHeader('Content-Type', 'application/octet-stream')
  res.setHeader('Content-Encoding', 'gzip')
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Sprite', JSON.stringify(layout))
  res.end(data)
}
