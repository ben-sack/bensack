// Rebuild the 993's recorded layers (Graphite sound, development pages) from the CC0 sources.
// Authoring tool, not a site dependency: requires ffmpeg with libmp3lame on PATH.
//
//   node scripts/prepare-graphite-sound.mjs /path/to/sources /path/to/scratch
//
// The sources are the Freesound HQ previews named <sound id>.mp3 (ids and pages in
// docs/handoffs/graphite-sound.md, Provenance). Intermediate PCM goes to the scratch folder, outside
// the repository. Loops are made cyclic (the tail crossfaded into the head) and written with 0.1 s of
// the cycle either side, so a loop between `loopStart` and `loopEnd` is seamless whatever priming
// the MP3 decoder leaves in.

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const [src, scratch] = process.argv.slice(2)
if (!src || !scratch) { console.error('usage: node scripts/prepare-graphite-sound.mjs <sources> <scratch>'); process.exit(2) }
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public/sounds/graphite-993')
mkdirSync(out, { recursive: true }); mkdirSync(scratch, { recursive: true })
const SR = 44100, PAD = .1

// name: [source id, start s, duration s, kind, extra]
const CUTS = {
  idle:      ['675268', 8.6, 4.0, 'loop', { xfade: .5, rms: -19, rpm: 950, highpass: 25, lowpass: 9000 }],
  skid:      ['76804', 8.15, 1.0, 'loop', { xfade: .2, rms: -21, highpass: 300, lowpass: 9000 }],
  crank:     ['629313', 6.55, .65, 'shot', { peak: -4, fadeIn: .005, fadeOut: .06, highpass: 40 }],
  latch:     ['630562', 4.86, .42, 'shot', { peak: -6, fadeIn: .003, fadeOut: .12, highpass: 60 }],
  shut:      ['630562', 6.98, .8, 'shot', { peak: -3, fadeIn: .003, fadeOut: .25, highpass: 35 }],
  brakeOn:   ['818295', .86, .55, 'shot', { peak: -6, fadeIn: .004, fadeOut: .12, highpass: 120 }],
  brakeOff:  ['818295', 3.16, .75, 'shot', { peak: -6, fadeIn: .004, fadeOut: .2, highpass: 80 }],
}

function decode(id, start, dur, { highpass = 20, lowpass = 16000 } = {}) {
  const file = join(src, `${id}.mp3`)
  if (!existsSync(file)) throw Error(`missing source ${file}`)
  const raw = join(scratch, `${id}-${start}-${dur}.f32`)
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(start), '-t', String(dur), '-i', file,
    '-af', `highpass=f=${highpass},lowpass=f=${lowpass}`, '-ac', '1', '-ar', String(SR), '-f', 'f32le', raw])
  const b = readFileSync(raw)
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
}
const rmsDb = x => 10 * Math.log10(x.reduce((a, v) => a + v * v, 0) / x.length + 1e-12)
const peakDb = x => 20 * Math.log10(x.reduce((a, v) => Math.max(a, Math.abs(v)), 0) + 1e-12)
const scale = (x, db) => { const k = 10 ** (db / 20); for (let i = 0; i < x.length; i++) x[i] *= k; return x }

function encode(name, x) {
  const raw = join(scratch, `${name}.out.f32`)
  writeFileSync(raw, Buffer.from(x.buffer, x.byteOffset, x.byteLength))
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', raw,
    '-c:a', 'libmp3lame', '-b:a', '96k', join(out, `${name}.mp3`)])
}

const manifest = { version: 1, sampleRate: SR, files: {} }
for (const [name, [id, start, dur, kind, o]] of Object.entries(CUTS)) {
  if (kind === 'loop') {
    const L = Math.round(dur * SR), X = Math.round(o.xfade * SR)
    const s = decode(id, start, dur + o.xfade, o)
    // One cycle: the first X samples crossfade (equal power) the segment's continuation into its head.
    const C = new Float32Array(L)
    for (let i = 0; i < L; i++) {
      if (i < X) { const t = i / X; C[i] = s[i] * Math.sin(t * Math.PI / 2) + s[L + i] * Math.cos(t * Math.PI / 2) }
      else C[i] = s[i]
    }
    scale(C, o.rms - rmsDb(C))
    const P = Math.round(PAD * SR), file = new Float32Array(L + 2 * P)
    for (let i = 0; i < file.length; i++) file[i] = C[((i - P) % L + L) % L]
    encode(name, file)
    manifest.files[name] = { src: `${name}.mp3`, loopStart: PAD, loopEnd: PAD + L / SR, ...(o.rpm ? { rpm: o.rpm } : {}), source: id }
  } else {
    const x = decode(id, start, dur, o), n = x.length, fi = Math.round(o.fadeIn * SR), fo = Math.round(o.fadeOut * SR)
    for (let i = 0; i < fi; i++) x[i] *= i / fi
    for (let i = 0; i < fo; i++) x[n - 1 - i] *= i / fo
    scale(x, o.peak - peakDb(x))
    encode(name, x)
    manifest.files[name] = { src: `${name}.mp3`, source: id }
  }
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(Object.keys(manifest.files).join(', '))
