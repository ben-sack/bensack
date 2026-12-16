// Graphite City: every drawable surface carries two looks so the world can turn from graphite
// to colour without new geometry:
//   tone   the approved Graphite base value (0 ink … 1 paper), shaded by the v13 treatment
//   color  the surface's real colour, display-referred sRGB 0..1
// and a material id the shader uses for drawn detail (brick courses, mullions, planks…).
// Pure data; shared by the architecture builder, the scene and the tests.

export const MAT = {
  plain: 0, brick: 1, stone: 2, concrete: 3, glass: 4, curtain: 5, metal: 6, roof: 7, tiles: 8, fabric: 9,
  wood: 10, asphalt: 11, paving: 12, lawn: 13, water: 14, marking: 15, foliage: 16, far: 17, trim: 18, lamp: 19,
  paint: 20, sign: 21,
}

const s = (mat, tone, hex) => Object.freeze({ mat: MAT[mat], tone, color: Object.freeze([0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)) })

export const SURFACES = Object.freeze({
  // masonry
  brickRed: s('brick', .7, '94493a'), brickBrown: s('brick', .64, '73473a'), brickBuff: s('brick', .82, 'c4a983'),
  brickWhite: s('brick', .9, 'e2ddd2'), brickDark: s('brick', .58, '5a3b33'),
  limestone: s('stone', .87, 'd6cdb6'), granite: s('stone', .7, '8c8a86'), sandstone: s('stone', .82, 'c9a67e'),
  concreteWarm: s('concrete', .84, 'bdb7ad'), concreteCool: s('concrete', .8, 'a7adb0'), concreteDark: s('concrete', .66, '7c7d7c'),
  // rendered and painted walls
  stuccoCream: s('plain', .92, 'eee0c2'), stuccoSage: s('plain', .86, 'b3c2a3'), stuccoTerracotta: s('plain', .78, 'cc8562'),
  stuccoBlue: s('plain', .87, 'a9c1d1'), stuccoButter: s('plain', .9, 'f2d98c'), stuccoRose: s('plain', .88, 'e5b8ad'),
  stuccoWhite: s('plain', .94, 'f1eee6'), stuccoGrey: s('plain', .82, 'a9a8a3'),
  // glass
  glass: s('glass', .52, '52677a'), glassGreen: s('glass', .52, '566b66'), glassDark: s('glass', .42, '333b43'), glassShop: s('glass', .5, '43535f'),
  curtainBlue: s('curtain', .6, '5f7d96'), curtainBronze: s('curtain', .56, '736656'), curtainSilver: s('curtain', .66, '9aa3aa'), curtainGreen: s('curtain', .6, '5d7a72'),
  // metal and trim
  metalGrey: s('metal', .78, '9ba0a2'), metalRust: s('metal', .66, '995040'), metalGreen: s('metal', .5, '3b6150'), metalBlack: s('metal', .4, '25282a'),
  trimWhite: s('trim', .94, 'eae8e1'), trimBlack: s('trim', .36, '1f2021'), trimGreen: s('trim', .44, '22453a'), trimCream: s('trim', .9, 'e6dcc2'),
  // roofs
  roofTar: s('roof', .62, '4d4d4f'), roofGravel: s('roof', .78, '8f8b84'), slate: s('tiles', .58, '545e6b'), terracottaTile: s('tiles', .64, 'a8573d'),
  copper: s('metal', .74, '6b9e8c'),
  // shopfronts
  awningRed: s('fabric', .6, 'b32e29'), awningGreen: s('fabric', .56, '2a6147'), awningNavy: s('fabric', .5, '27345a'),
  awningMustard: s('fabric', .76, 'd4a133'), awningTeal: s('fabric', .58, '1f7378'), awningStripe: s('fabric', .66, 'b32e29'),
  doorGreen: s('wood', .44, '23493a'), doorRed: s('wood', .5, '8c2a22'), doorBlack: s('wood', .34, '1e1f20'), doorWood: s('wood', .58, '8c6140'),
  // ground
  asphalt: s('asphalt', .8, '65676b'), paving: s('paving', .9, 'bfbab0'), kerb: s('stone', .84, 'a6a39c'), lawn: s('lawn', .84, '73944f'),
  water: s('water', .86, '407380'), markWhite: s('marking', .97, 'f2f2ed'), markYellow: s('marking', .97, 'edc233'),
  court: s('paving', .86, 'b3573d'),
  // planting and street
  leaf: s('foliage', .7, '547a42'), leafLight: s('foliage', .74, '6b8547'), leafDark: s('foliage', .66, '476b4c'), trunk: s('wood', .42, '5c4738'),
  lampPost: s('metal', .42, '263330'), lampHead: s('lamp', .8, 'e6dfcc'),
  // far scenery (beyond the fog)
  ridge: s('far', .9, '8c9ea8'), bridge: s('far', .86, 'bf4d2e'),
  lighthouse: s('plain', .9, 'f2efe6'), lighthouseBand: s('plain', .62, 'b82e26'),
  // street level: parked cars (paint takes its colour per car; its graphite tone follows that colour)
  paint: s('paint', .7, 'ffffff'), tyre: s('trim', .24, '1c1c1d'), carGlass: s('glass', .42, '2e363d'),
  tailLamp: s('lamp', .5, 'a8231c'), bumper: s('trim', .34, '2a2b2c'), chrome: s('metal', .82, 'c4c7c9'),
  // signs (lettering drawn in the shader on `lettered` signs)
  signRed: s('sign', .5, '9e2a22'), signNavy: s('sign', .42, '23304f'), signGreen: s('sign', .46, '1f5a40'),
  signCream: s('sign', .9, 'efe6cf'), signBlack: s('sign', .3, '1d1e1f'), signGold: s('sign', .74, 'c99a3a'),
  signTeal: s('sign', .52, '1d6b6e'), signWhite: s('sign', .94, 'f2f0ea'), streetSign: s('sign', .46, '23613f'),
  // furniture
  postBox: s('plain', .5, 'b3261e'), newsBlue: s('plain', .52, '2f5f9e'), newsYellow: s('plain', .82, 'e0b52e'),
  hydrant: s('metal', .56, 'b8322a'), binGreen: s('metal', .46, '2d4a3c'), benchWood: s('wood', .66, '9c7450'),
  signalBox: s('metal', .36, '2b2e2c'), lensRed: s('lamp', .62, 'd8362a'), lensRedDim: s('plain', .36, '5a2420'),
  lensAmber: s('plain', .4, '6b5224'), lensGreen: s('plain', .38, '24473a'), lensGreenLit: s('lamp', .66, '4fd68a'),
  poster: s('sign', .8, 'e9c46a'), posterBlue: s('sign', .62, '4f86b8'), manhole: s('metal', .45, '3c3d3e'), pitGrate: s('metal', .4, '343536'),
  umbrellaRed: s('fabric', .62, 'c0392b'), umbrellaCream: s('fabric', .9, 'efe7d2'), umbrellaGreen: s('fabric', .56, '2e6b4f'),
})

/** Pick from a list with a 0..1 random value. */
export const pick = (list, u) => list[Math.min(list.length - 1, Math.floor(u * list.length))]

export const PALETTES = {
  brick: ['brickRed', 'brickRed', 'brickBrown', 'brickBuff', 'brickWhite', 'brickDark'],
  stucco: ['stuccoCream', 'stuccoSage', 'stuccoTerracotta', 'stuccoBlue', 'stuccoButter', 'stuccoRose', 'stuccoWhite'],
  concrete: ['concreteWarm', 'concreteCool', 'concreteWarm', 'concreteDark'],
  curtain: ['curtainBlue', 'curtainBronze', 'curtainSilver', 'curtainGreen'],
  awning: ['awningRed', 'awningGreen', 'awningNavy', 'awningMustard', 'awningTeal', 'awningStripe'],
  door: ['doorGreen', 'doorRed', 'doorBlack', 'doorWood'],
  trim: ['trimWhite', 'trimBlack', 'trimGreen', 'trimCream'],
  leaf: ['leaf', 'leafLight', 'leafDark'],
  sign: ['signRed', 'signNavy', 'signGreen', 'signCream', 'signBlack', 'signGold', 'signTeal', 'signWhite'],
  umbrella: ['umbrellaRed', 'umbrellaCream', 'umbrellaGreen'],
}

/** Real-world car paints by rough frequency (sRGB 0..1): parked cars take one each. */
export const CAR_PAINTS = [
  'eeeeec', 'eeeeec', 'f2f1ec', '1b1c1e', '1b1c1e', '25272a', 'a9adb1', 'a9adb1', '8c9095', '5e6267', '5e6267',
  '23355c', '2c4a6e', '9b2a24', '3d4f5c', '3a5a45', 'c9bfa6', '7a8c99', 'd9c25a', 'e3e0d6',
].map(h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255))

/** A surface with shader-drawn windows on it (floor height in metres): for faces seen only obliquely. */
export const windowed = (surf, floorHeight) => Object.freeze({ ...surf, floor: floorHeight })
/** A sign with a line of lettering drawn in the shader, centred at world height y (metres). */
export const lettered = (surf, y) => Object.freeze({ ...surf, floor: y })
/** Fabric with stripes (drawn in the shader). */
export const striped = surf => Object.freeze({ ...surf, floor: 1 })

// Car: tone classes from the approved lookdev; colours for when colour arrives. The body colour is a
// placeholder until the 993's real paint is chosen.
export const CAR_COLORS = {
  body: [0.62, 0.11, 0.1], glass: [0.2, 0.24, 0.27], chrome: [0.76, 0.78, 0.79], trim: [0.12, 0.12, 0.12], black: [0.07, 0.07, 0.07],
  lights: [0.9, 0.88, 0.8], lens: [0.82, 0.82, 0.8], rim: [0.72, 0.73, 0.74], rubber: [0.09, 0.09, 0.09], plate: [0.93, 0.91, 0.84],
}
