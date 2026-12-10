const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

// Keep the compact composition; progressively fill the larger gaps on desktop.
// These are approved scenery assets only, never new colliders or actor scaling.
const WIDE = {
  meadow: {
    trees: [['pine-short', 205, 484, 116, .29, 1], ['pine-pair', 718, 477, 126, .31]],
    ground: [['shrub', 210, 490, 25, .40], ['grass', 480, 490, 18, .46, 1], ['grass', 750, 490, 20, .46]],
  },
  alpine: {
    trees: [['pine-short', 245, 484, 105, .28], ['pine-pair', 728, 480, 112, .30, 1]],
    ground: [['shrub', 205, 490, 22, .38], ['grass', 550, 490, 17, .44], ['rocks', 780, 490, 18, .42]],
  },
}

// Include optional wide-screen additions in scene asset admission so resizing
// a sparse saved layout cannot reveal an undecoded prop.
export function sceneryAssetNames(source,name) {
  return Object.fromEntries(['ridge','trees','ground'].map(layer=>[layer,[...source[layer],...(WIDE[name]?.[layer]||[])]]))
}

export function composeScenery(source, name, view) {
  const density = clamp((view.width - 900) / 700, 0, 1)
  // Enlarging every layer equally made low-resolution ridges compete with
  // foreground trees. Fill width with spacing and trees, keeping distant art small.
  const ridgeScale = 1 + density * .15
  const treeScale = 1 + density * .35
  const depth = clamp((view.height - 240) / 400, .4, 1)
  const result = {}
  for (const layer of ['ridge', 'trees', 'ground']) {
    const extras = density ? (WIDE[name]?.[layer] || []).map(a => {
      const prop = [...a]; prop[4] *= density; return prop
    }) : []
    const props = layer === 'ridge' ? [...extras, ...source[layer]] : [...source[layer], ...extras]
    result[layer] = props.map(a => {
      const prop = [...a]
      prop[1] = view.sceneryX(a[1])
      let size = a[3]
      if (layer === 'ridge') {
        let bottom = a[2]
        if (name === 'meadow' && a[0] === 'mountains') bottom += density * 85
        if (name === 'meadow' && a[0] === 'hills') {
          // Foothills enter from the edges and sit low behind the vegetation.
          // Keep the central mountain range readable, rather than crossing it
          // with a second large, apparently floating hillside.
          const side = a[1] < 450 ? -1 : 1
          prop[1] = view.sceneryX(a[1] + side * density * 100)
          bottom += (438 - bottom) * density
          prop[4] *= 1 - density * .25
        }
        // Short windows still need a quiet, readable area around the DOM copy.
        prop[2] = 490 - (490 - bottom) * depth
        if(view.quietTop)prop[2]=Math.min(490,Math.max(prop[2],view.world(0,view.quietTop+48).y))
        const room = view.screen(0, prop[2]).y - Math.max(view.height * .36,view.quietTop||0)
        size = Math.min(size * ridgeScale, Math.max(24, room))
      } else if (layer === 'trees') {
        const edge = a[1] < 160 || a[1] > 790 ? 1.18 : 1
        const room = view.screen(0, a[2]).y - Math.max(view.height * .40,view.quietTop||0)
        size = Math.min(size * treeScale * edge, Math.max(24, room))
      } else size *= 1 + density * .12
      prop[3] = size
      return prop
    })
  }
  return result
}
