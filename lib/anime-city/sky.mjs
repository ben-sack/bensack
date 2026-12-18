// The horizon wraps at the uphill view. Colours here, the sign inks and City vertex
// colours are all in display space, like gouache swatches.
export const palettes = {
  teal: {
    sky: ['#128fa7', '#36cabe', '#adf2d2'], cloud: ['#75e1ce', '#d5ffe2', '#fffce0'],
    land: ['#81cfbd', '#59b2ab', '#3f9297'], water: '#38a7ac', sun: [.18,.92,.57],
    light: [1.045, 1.034, .94], shade: [.56, .69, .75], bounce: [.028,.046,.072],
    asphalt: [.386,.535,.54], mist: [.7,.925,.84], ink: [.069,.115,.16], haze: .009, glow: 0,
  },
  fog: {
    sky: ['#9678b6', '#fa9891', '#ffda96'], cloud: ['#f5a1a0', '#ffc098', '#ffe6a6'],
    land: ['#e39792', '#be849d', '#9d7396'], water: '#ef9b95', sun: [-.72,.53,.36],
    light: [1.22,.879,.622], shade: [.63,.477,.67], bounce: [.112,.067,.142],
    asphalt: [.525,.421,.528], mist: [1,.735,.689], ink: [.168,.088,.193], haze: .021, glow: .4,
  },
  indigo: {
    sky: ['#17114e', '#3445b4', '#fb819e'], cloud: ['#4746aa', '#8560ca', '#ff9ebe'],
    land: ['#795da8', '#413c8e', '#29256d'], water: '#37378a', sun: [-.28,.92,-.57],
    light: [.573,.7,1.029], shade: [.255,.286,.557], bounce: [.058,.04,.163],
    asphalt: [.238,.264,.484], mist: [.48,.343,.758], ink: [.044,.032,.156], haze: .012, glow: 1,
  },
}

export const presets = { teal: 0, fog: .5, indigo: 1 }

// Interpolate the lighting swatches in their native display space. The same
// weights tint the sky layers, with zero slope at all three approved looks.
export function lightingAt(timeOfDay) {
  const t = Math.max(0, Math.min(1, timeOfDay))
  const a = t <= .5 ? palettes.teal : palettes.fog
  const b = t <= .5 ? palettes.fog : palettes.indigo
  const u = t <= .5 ? 2*t : 2*t-1, w = u*u*(3-2*u)
  const mix = (x,y) => x*(1-w) + y*w
  const out = { weights: t <= .5 ? [1-w,w,0] : [0,1-w,w], timeOfDay: t }
  for (const key of ['light','shade','bounce','asphalt','mist','ink','sun']) {
    out[key] = a[key].map((v,i) => mix(v,b[key][i]))
  }
  for (const key of ['haze','glow']) out[key] = mix(a[key],b[key])
  return out
}

export function paintSky(p) {
  // Equirectangular, cropped above and below the camera's field of view.
  const sky = document.createElement('canvas')
  sky.width = 3072; sky.height = 768
  const g = sky.getContext('2d')
  g.scale(.75,.75)
  let seed = 253
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const gradient = g.createLinearGradient(0, 0, 0, 545)
  gradient.addColorStop(0, p.sky[0]); gradient.addColorStop(.62, p.sky[1]); gradient.addColorStop(1, p.sky[2])
  g.fillStyle = gradient; g.fillRect(0, 0, 4096, 1024)
  function oval(x, y, w, h, color) {
    g.beginPath(); g.ellipse(x, y, w, h, 0, 0, Math.PI * 2); g.fillStyle = color; g.fill()
  }
  if (p === palettes.indigo) {
    const beforeStars = seed
    for (let i = 0; i < 860; i++) oval(rnd() * 4096, rnd() * 437, 1, 1, '#feffd8')
    seed = beforeStars
  }
  const sun = 2115
  function stroke(x, y, w, h, color) {
    g.beginPath(); g.moveTo(x, y)
    g.quadraticCurveTo(x + w * .66, y - h * .4, x + w, y - h)
    g.quadraticCurveTo(x + w * .38, y + h * .81, x, y)
    g.fillStyle = color; g.fill()
  }
  function clouds(x, y, r) {
    // A lit rim, hard scalloped shadow and wind-torn wisps along the base.
    for (let i = 0; i < 22; i++) {
      const dx = (rnd() - .5) * r * 3.65, size = r * (.12 + .35 * rnd()) * (1 - .33 * Math.abs(dx / r))
      const u = x + dx, v = y - r * Math.max(.01, 1 - Math.abs(dx / r)) * rnd()
      const phase = i * 3.41
      function tuft(px, py, tint) {
        g.beginPath()
        for (let j = 0; j <= 120; j++) {
          const a = j * Math.PI / 60
          const radius = size * (1 + .06 * Math.sin(9*a + phase) + .026 * Math.cos(21*a - phase) + .014 * Math.cos(47*a))
          g.lineTo(px + radius * (Math.cos(a) - .38 * Math.sin(a)), py + radius * .74 * Math.sin(a))
        }
        g.fillStyle = tint; g.fill()
      }
      tuft(u, v, p.cloud[2])
      tuft(u - size * .1, v + size * .14, p.cloud[1])
      tuft(u - size * .37, v + size * .44, p.cloud[0])
      stroke(u - size * 2.35, v + size, size * 3.8, size * .5, p.cloud[0])
      stroke(u + size * .28, v - size * .67, size * 1.7, size * .26, p.cloud[1])
    }
    stroke(x - r * 2.54, y + r * .39, r * 4.8, r * .45, p.cloud[1])
  }
  for (const [x,y,r] of [[812,414,201],[1588,392,157],[1893,423,115],[2397,416,177],[3000,361,163]]) clouds(x,y,r)
  const seamSeed = seed
  clouds(109, 390, 153)
  seed = seamSeed
  clouds(4205, 390, 153)
  for (let i = 0; i < 119; i++) {
    const y = 34 + rnd() * 443
    stroke(rnd() * 3810, y, 47 + rnd() * 244, 1 + rnd() * 9, p.cloud[i % 2])
  }
  for (const [x, y, size] of [[2060,292,1],[2018,270,.63],[2079,266,.68],[2186,343,.5]]) {
    g.save(); g.translate(x,y); g.scale(size,size); g.rotate(Math.sin(x) * .46)
    g.fillStyle = p.land[2]; g.beginPath(); g.moveTo(-18,-7)
    g.quadraticCurveTo(-4,-5,0,0); g.quadraticCurveTo(5,-8,17,-8)
    g.quadraticCurveTo(6,-5,0,4); g.quadraticCurveTo(-9,-5,-18,-7); g.fill()
    g.restore()
  }
  for (let j = 0; j < 3; j++) {
    g.beginPath(); g.moveTo(0, 620)
    for (let x = 0; x <= 4096; x += 5) {
      const a = x * Math.PI / 2048
      const y = 499 + j * 27 + Math.sin(a * 13 + j * 3) * 24 + Math.cos(a * 26 - j) * 9 + rnd() * 4
      g.lineTo(x, y)
    }
    g.lineTo(4096, 620); g.fillStyle = p.land[j]; g.fill()
  }
  g.fillStyle = p.water; g.fillRect(0, 577, 4096, 447)
  for (let i = 0; i < 970; i++) {
    const y = 577 + rnd() * 250
    oval(i % 2 ? rnd() * 4096 : sun + (rnd() - .5) * (y - 538), y, 1 + rnd() * 18, .3 + rnd() * 1.3, i % 3 ? p.cloud[0] : '#fffbd1')
  }
  return sky
}
