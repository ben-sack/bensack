// Graphite City: every drawable surface carries two looks so the world can turn from graphite
// to colour without new geometry:
//   tone   the approved Graphite base value (0 ink … 1 paper), shaded by the v13 treatment
//   color  the surface's real colour, display-referred sRGB 0..1
// and a material id the shader uses for drawn detail (brick courses, mullions, planks…).
// Pure data; shared by the architecture builder, the scene and the tests.

export const MAT = {
  plain: 0, brick: 1, stone: 2, concrete: 3, glass: 4, curtain: 5, metal: 6, roof: 7, tiles: 8, fabric: 9,
  wood: 10, asphalt: 11, paving: 12, lawn: 13, water: 14, marking: 15, foliage: 16, far: 17, trim: 18, lamp: 19,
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
}

/** A surface with shader-drawn windows on it (floor height in metres): for faces seen only obliquely. */
export const windowed = (surf, floorHeight) => Object.freeze({ ...surf, floor: floorHeight })
/** Fabric with stripes (drawn in the shader). */
export const striped = surf => Object.freeze({ ...surf, floor: 1 })

// Car: tone classes from the approved lookdev; colours for when colour arrives. The body colour is a
// placeholder until the 993's real paint is chosen.
export const CAR_COLORS = {
  body: [0.62, 0.11, 0.1], glass: [0.2, 0.24, 0.27], chrome: [0.76, 0.78, 0.79], trim: [0.12, 0.12, 0.12], black: [0.07, 0.07, 0.07],
  lights: [0.9, 0.88, 0.8], lens: [0.82, 0.82, 0.8], rim: [0.72, 0.73, 0.74], rubber: [0.09, 0.09, 0.09], plate: [0.93, 0.91, 0.84],
}
