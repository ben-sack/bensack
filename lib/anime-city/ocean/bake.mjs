// zerolang's two 256² FFT cascades repeat exactly every ten seconds. Collapse
// the fields we use into one RGBA8 volume (x, z, time). Trilinear filtering
// gives us smooth playback, seeking and wrap without per-frame uploads.
export const size = 128, frames = 64, period = 10

export function bake({ memory, prepare, buffer_table_ptr }) {
  const table = new Uint32Array(memory.buffer, buffer_table_ptr(), 18)
  const field = i => new Float32Array(memory.buffer, table[2*i], table[2*i+1]/4)
  const swell = field(1), slope = field(2), chop = field(4)
  const data = new Uint8ClampedArray(size*size*frames*4)
  let out = 0
  for (let t=0; t<frames; t++) {
    prepare(t*period/frames)
    for (let z=0; z<256; z+=2) for (let x=0; x<256; x+=2) {
      const i = z*256+x
      data[out++] = 128 + 16*swell[4*i]                 // height
      data[out++] = 128 + 256*slope[2*i+1]             // cross-shore slope
      data[out++] = 128 + 256*chop[2*i+1]              // short waves
      data[out++] = 128 + 160*(1-swell[4*i+3])        // compression
    }
  }
  return new Uint8Array(data.buffer)
}
