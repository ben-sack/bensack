import type { CraftCollectionId } from './data'

// ─── Exhibits ───────────────────────────────────────────────────────────────
// Kept beside lib/data.ts (same typed, in-source content model) but in its own
// module, so Work and the study view never ship exhibit copy in their bundles.
// Interactive work beyond the seeded studies. One small list serves both
// Craft's world-building / motion / experiments shelves and the playground
// directory, so an exhibit is described once. Every preview is a real capture
// of the engine it opens (provenance: docs/handoffs/creative-studio-playground.md);
// nothing here starts a runtime. The engines behind each `href` differ and own
// their own lifecycles: this is metadata, not a framework.
export type ExhibitKind = 'world' | 'motion' | 'control' | 'ascii' | 'generative' | 'garage' | 'between-worlds' | 'arcade'

export interface CreativeExhibit {
  id: string
  kind: ExhibitKind
  title: string
  /** One-line annotation, in the captions' voice. */
  note: string
  href: string
  preview: { src: string; alt: string; width: number; height: number }
}

export const PLAYGROUND_PATH = '/craft/playground'

export const exhibits: CreativeExhibit[] = [
  {
    id: 'world', kind: 'world', title: 'Graphite world', href: `${PLAYGROUND_PATH}/world`,
    note: 'Arrange a small coast or mountain meadow and watch Ben and Andy live in it.',
    preview: { src: '/craft/previews/world-coastal.webp', alt: 'The coastal Graphite scene in pencil tones: the sea, dune grass and driftwood, with Ben and Andy on the sand.', width: 960, height: 600 },
  },
  {
    id: 'motion', kind: 'motion', title: 'Motion studio', href: `${PLAYGROUND_PATH}/motion`,
    note: 'Movement, shared moments and quiet sequences with Ben and Andy.',
    preview: { src: '/craft/previews/motion.webp', alt: 'Ben sitting on a hairline ledge, sketching, drawn in graphite.', width: 960, height: 600 },
  },
  {
    id: 'control', kind: 'control', title: 'Graphite Control', href: `${PLAYGROUND_PATH}/control`,
    note: 'Walk, jump and climb with Ben across rocks and pencil-line ledges.',
    preview: { src: '/craft/previews/control.webp', alt: 'Ben hanging by his hands from a thin pencil line above the ground, drawn in graphite.', width: 960, height: 600 },
  },
  {
    id: 'ascii', kind: 'ascii', title: 'ASCII worlds', href: `${PLAYGROUND_PATH}/ascii`,
    note: 'The original character-drawn landscapes, with weather and wandering buddies.',
    preview: { src: '/craft/previews/ascii.webp', alt: 'A landscape drawn entirely in text characters, with small buddies walking along the ground.', width: 960, height: 600 },
  },
  {
    id: 'generative', kind: 'generative', title: 'Generative lab', href: `${PLAYGROUND_PATH}/generative`,
    note: 'Choose a family, search for a seed, keep the one you like.',
    preview: { src: '/craft/previews/generative.webp', alt: 'Curl Flow I: fine grey lines swirling into loose eddies.', width: 960, height: 600 },
  },
  {
    id: 'garage', kind: 'garage', title: 'Graphite Garage', href: `${PLAYGROUND_PATH}/garage`,
    note: 'A study of mechanical motion, featuring a Porsche 911 Turbo and Toyota Tacoma.',
    preview: { src: '/craft/previews/garage.webp', alt: 'A Porsche 911 Turbo drawn in graphite, parked on a pencil line with its door open.', width: 960, height: 600 },
  },
  {
    id: 'between-worlds', kind: 'between-worlds', title: 'Between Worlds v0.1', href: `${PLAYGROUND_PATH}/between-worlds`,
    note: 'The first 2D→3D study, December 2026: the drawn 911 drives away and, at speed, becomes a rendered car.',
    preview: { src: '/craft/previews/between-worlds.webp', alt: 'The Porsche 911 Turbo at speed, halfway between drawing and render: pencil contours and hatching over the graphite car.', width: 960, height: 600 },
  },
  {
    id: 'arcade', kind: 'arcade', title: 'Buddy Run', href: '/play',
    note: 'A tiny ASCII arcade. Jump the hazards, duck the birds.',
    preview: { src: '/craft/previews/buddy-run.webp', alt: 'The Buddy Run title screen drawn in text characters.', width: 960, height: 600 },
  },
]

export const exhibit = (id: string) => exhibits.find((e) => e.id === id)

/** A shelf of exhibits on the Craft page (world-building, motion, experiments). */
export interface ExhibitShelf {
  id: Exclude<CraftCollectionId, 'generative'>
  title: string
  exhibits: string[]
}

export const craftShelves: ExhibitShelf[] = [
  { id: 'world-building', title: 'World-building', exhibits: ['world'] },
  { id: 'motion', title: 'Movement & mechanics', exhibits: ['motion', 'control', 'garage', 'between-worlds'] },
  { id: 'experiments', title: 'Experiments', exhibits: ['ascii', 'generative', 'arcade'] },
]

/** Resolve shelves to exhibits; unknown ids are ignored and empty shelves omitted. */
export function composeShelves(shelves: ExhibitShelf[] = craftShelves, list: CreativeExhibit[] = exhibits) {
  return shelves
    .map((shelf) => ({ shelf, exhibits: shelf.exhibits.map((id) => list.find((e) => e.id === id)).filter((e): e is CreativeExhibit => !!e) }))
    .filter((s) => s.exhibits.length > 0)
}

/**
 * Second path segments under /craft that are not studies. `/craft/[slug]`
 * generates one page per study; a study slug must never shadow (or be
 * shadowed by) a static Craft route.
 */
export const RESERVED_CRAFT_SEGMENTS = ['playground', 'graphite', 'studies'] as const

/** Editorial groups only: no shared runtime or persisted state. */
export const exhibitGroups = [
  { id: 'graphite', title: 'Graphite', note: 'Hand-drawn worlds, shared moments and mechanical motion.', ids: ['world', 'motion', 'control', 'garage', 'between-worlds'] },
  { id: 'experiments', title: 'Other experiments', note: 'Text landscapes, generative drawings and a tiny arcade.', ids: ['ascii', 'generative', 'arcade'] },
].map(group => ({ ...group, exhibits: group.ids.map(id => exhibits.find(e => e.id === id)!) }))
