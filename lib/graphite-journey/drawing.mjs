// The lab's pencil hatching and the first turned perspective views overlap
// for the 1.3 s shade pass. At 2× that costs 20–25 ms per frame on M2.
// For forward play only, prepare the original frames losslessly at 60 Hz.
// Keep a small decode window and fall back to the live lab on a miss, seek,
// resize, memory limit or unsupported browser. No atlas or pixel edits.
const step = 1000/60
const count = 87, windowSize = 4
const limit = 32*1024*1024

export function prepareDrawing(lab, canvas, swap) {
  const start = swap-675
  const { width,height } = canvas
  const ctx = canvas.getContext('2d')
  const frames = [], pending = new Map()
  let closed = false, bytes = 0, decoding = 0
  const stale = () => closed || canvas.width!==width || canvas.height!==height
  function drop(i) {
    pending.get(i)?.close()
    pending.delete(i)
  }
  function dispose() {
    closed = true
    for (const i of pending.keys()) drop(i)
    frames.length = bytes = 0
  }
  async function warm() {
    if (!lab.inspect().wheelsReady || typeof createImageBitmap!=='function' || width*height>2800000) return
    for (let i=0;i<count;i++) {
      if (stale()) return dispose()
      lab.seek(start+i*step)
      const {sample,carScreen} = lab.inspect()
      const blob = await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
      if (stale() || !blob || bytes+blob.size>limit) return dispose()
      frames.push({blob,sample,carScreen})
      bytes += blob.size
    }
  }
  function paint(time) {
    if (closed || frames.length<count || time<start-450) return null
    const next = Math.round((time-start)/step)
    if (stale() || next>=count) { dispose(); return null }
    for (const i of pending.keys()) if (i<next) drop(i)
    const first = Math.max(0,next)
    for (let i=first;i<Math.min(count,first+windowSize);i++) {
      if (pending.has(i) || decoding>=windowSize) continue
      decoding++
      pending.set(i,null)
      createImageBitmap(frames[i].blob).then(bitmap=>{
        decoding--
        if (closed || !pending.has(i)) bitmap.close()
        else pending.set(i,bitmap)
      }).catch(()=>dispose())
    }
    const bitmap = pending.get(next)
    if (!bitmap) return null
    ctx.save()
    ctx.resetTransform()
    ctx.drawImage(bitmap,0,0)
    ctx.restore()
    return frames[next]
  }
  return { warm,paint,dispose, get bytes() { return bytes } }
}
