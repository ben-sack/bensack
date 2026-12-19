import { slugify } from './utils'

// ─── Resume ──────────────────────────────────────────────────────────────────
// The substitutions are the short phrases available to the development tour.
// Keep the complete description and the phrases in one place.
function workDescription(parts: TemplateStringsArray, ...highlights: string[]) {
  return {
    description: String.raw(parts, ...highlights),
    ...(process.env.NODE_ENV !== 'production' && { highlights }),
  }
}

export const resume = {
  name: 'Ben Sack',
  location: 'Venice, CA',
  summary:
    'Engineer focused on building. reliable systems and making complex things easier to run.',
  contact: {
    email: 'contact@bensack.io',
    github: 'https://github.com/ben-sack',
    linkedin: 'https://www.linkedin.com/in/ben-sack',
    x: 'https://x.com/bensack_',
  },
  work: [
    {
      company: 'Databricks',
      title: 'Specialist Solutions Architect',
      start: '2025',
      end: 'Current',
      ...workDescription`Support ${'Fortune 500 manufacturers'} on Databricks, focusing on ${'streaming architecture'}, ${'DevOps pipelines'}, and ${'stabilizing production workloads'}.`,
    },
    {
      company: 'Disney Streaming',
      title: 'Senior ML Platform Engineer',
      start: '2024',
      end: '2025',
      ...workDescription`Built parts of the ${'recommendation backend'} and ${'real-time feature store'} for the ${'Hulu on Disney+ integration'}.`,
    },
    {
      company: 'Disney Streaming',
      title: 'Senior Data Engineer',
      start: '2022',
      end: '2024',
      ...workDescription`Built ${'subscriber metrics pipelines'} across ${'Disney+, Hulu, and ESPN'}. Designed ${'Fig, a config-driven ETL framework'} adopted org-wide.`,
    },
    {
      company: 'Progressive Insurance',
      title: 'Senior Data Engineer',
      start: '2020',
      end: '2022',
      ...workDescription`Led key parts of Progressive's ${'migration from on-prem to cloud'} and helped design the ${'big data platform'} still in use.`,
    },
    {
      company: 'Progressive Insurance',
      title: 'Systems Engineer',
      start: '2018',
      end: '2020',
      ...workDescription`Managed ${'on-prem and cloud infrastructure'}, resolved ${'production issues'}, and automated ${'recurring operational tasks'}.`,
    },
  ],
  education: [
    {
      school: 'Indiana University, Bloomington',
      degree: 'B.S. Computer Science',
      minor: 'Marketing & Business — Kelley School',
      start: '2014',
      end: '2018',
    },
  ],
  skills: [
    'Python', 'SQL', 'Spark', 'Structured Streaming', 'Snowflake',
    'AWS', 'Databricks', 'Airflow', 'MLflow', 'Feature Stores',
    'Kafka', 'Docker', 'Terraform', 'CI/CD', 'JavaScript', 'Go',
  ],
  currently: [
    { label: 'Specialist Solutions Architect at Databricks', href: 'https://databricks.com' },
    { label: 'Nvidia Ops Data Platform build out', href: 'https://nvidia.com' },
    { label: 'Meta Databricks ETL Framework'},
    { label: 'Backline - Sponsorship platform for live events', href: 'https://back-line.netlify.app' },
    { label: 'Streets Ahead - technical consultent', href: 'https://streetsaheadinc.com' },
    { label: 'sack.sh' },
  ],
  previously: [
    { label: 'Fig — config-driven ETL framework, Disney Streaming' },
    { label: 'ML feature store for Hulu on Disney+ integration' },
    { label: 'Cloud data platform migration at Progressive Insurance' },
    { label: 'Bristol Studios — e-commerce consulting', href: 'https://bristol-studio.com/' },
    { label: 'Streets Ahead — Shopify build', href: 'https://streetsaheadinc.com' },
  ],
  projects: [
    {
      title: 'Fig',
      description: 'Internal Disney framework to structure and deploy data pipelines',
      stack: ['Python', 'Pydantic', 'PySpark', 'Snowpark', 'Databricks'],
      href: 'https://disneystreaming.com',
    },
    {
      title: 'Bristol Studios',
      description: 'Athlesure brand at the intersection of fashion and basketball',
      stack: ['Shopify', 'Liquid', 'JavaScript', 'Consulting'],
      href: 'https://bristol-studio.com/',
    },
    {
      title: 'Streets Ahead',
      description: 'Luxury leather goods brand, made in the USA',
      stack: ['Shopify', 'Liquid', 'JavaScript', 'Consulting'],
      href: 'https://streetsaheadinc.com',
    },
    {
      title: 'Literally Balling',
      description: 'Basketball brand focused on handmade garments',
      stack: ['Shopify', 'Liquid', 'JavaScript', 'Consulting'],
      href: 'https://literallyballing.com',
    },
  ],
}

// ─── Craft ───────────────────────────────────────────────────────────────────
export type GenArtType = 'flow-field' | 'reaction-diffusion' | 'truchet' | 'charge-field' | 'curl-flow' | 'strange-attractor'   // extend as new algos are added

export interface CraftItem {
  date: string
  title: string
  src?: string
  genArt?: { type: GenArtType; seed: number }
  component?: boolean
  href?: string
  wrap?: number | boolean
  requiresPointer?: boolean
  aspectRatio?: number
  dark?: boolean
  slowMotion?: boolean
}

export const craftItems: CraftItem[] = [
  { date: 'April 2025',   title: 'Flow Field I',        genArt: { type: 'flow-field',        seed: 0x1f4e8a } },
  { date: 'April 2025',   title: 'Flow Field II',       genArt: { type: 'flow-field',        seed: 0xa3c7d2 } },
  { date: 'April 2025',   title: 'Strange Attractor IV', genArt: { type: 'strange-attractor', seed: 0x056987 } },
  { date: 'April 2025',   title: 'Flow Field III',      genArt: { type: 'flow-field',        seed: 0x5e2b9f } },
  { date: 'April 2025',   title: 'Charge Field I',      genArt: { type: 'charge-field',      seed: 0x46b54e } },
  { date: 'April 2025',   title: 'Strange Attractor V',  genArt: { type: 'strange-attractor', seed: 0xcc7b43 } },
  { date: 'April 2025',   title: 'Charge Field II',     genArt: { type: 'charge-field',      seed: 0x01c9e1 } },
  { date: 'April 2025',   title: 'Charge Field III',    genArt: { type: 'charge-field',      seed: 0xb732e9 } },
  { date: 'April 2025',   title: 'Strange Attractor VI', genArt: { type: 'strange-attractor', seed: 0x008aa7 } },
  { date: 'April 2025',   title: 'Curl Flow I',         genArt: { type: 'curl-flow',         seed: 0x5d6cbc } },
  { date: 'April 2025',   title: 'Curl Flow II',        genArt: { type: 'curl-flow',         seed: 0x23cbfc } },
  { date: 'April 2025',   title: 'Strange Attractor VII', genArt: { type: 'strange-attractor', seed: 0x298698 } },
  { date: 'April 2025',   title: 'Curl Flow III',       genArt: { type: 'curl-flow',         seed: 0x848c9d } },
  { date: 'April 2025',   title: 'Strange Attractor I',  genArt: { type: 'strange-attractor',  seed: 0x0bb03b } },
  { date: 'April 2025',   title: 'Strange Attractor II', genArt: { type: 'strange-attractor',  seed: 0xaab83b } },
  { date: 'April 2025',   title: 'Strange Attractor III', genArt: { type: 'strange-attractor', seed: 0xde68e0 } },
  { date: 'April 2025',   title: 'Strange Attractor VIII', genArt: { type: 'strange-attractor', seed: 0x0b9a2d } },
  { date: 'April 2025',   title: 'Strange Attractor IX', genArt: { type: 'strange-attractor', seed: 0x97e470 } },
]

export const craftItemsWithIds = craftItems.map((item) => ({
  ...item,
  id: slugify(item.title),
}))

// ─── Craft collections ──────────────────────────────────────────────────────
// A small, typed sketchbook structure. Every collection is optional content:
// the page renders only collections that have published studies, so future
// world-building, motion or experiment work is added here (with approved
// assets and factual descriptions) rather than through placeholders.
// `craftItems` above stays the single source of studies, titles, seeds and
// routes; collections and layout only decide presentation.
export type CraftCollectionId = 'generative' | 'world-building' | 'motion' | 'experiments'

/**
 * One composed row of the editorial layout, referencing studies by slug.
 *  - feature: one study across the content width.
 *  - pair:    two equal studies.
 *  - lead:    one larger and one smaller study in reading order; `side` says
 *             which of the two (left = first, right = second) is the larger.
 * Studies a collection does not place in a row are shown afterwards as a
 * quieter sheet of smaller studies, so no study can be dropped by curation.
 */
export type CraftRow =
  | { kind: 'feature'; studies: [string] }
  | { kind: 'pair'; studies: [string, string] }
  | { kind: 'lead'; side: 'left' | 'right'; studies: [string, string] }

export interface CraftCollection {
  id: CraftCollectionId
  title: string
  /** Studies (slugs of `craftItems`) in presentation order, before the sheet. */
  rows: CraftRow[]
  /** Order of the remaining studies in the sheet. Unlisted studies follow in data order. */
  sheet?: string[]
  /** Collection membership. */
  includes: (item: CraftItem) => boolean
}

// Curated from the rendered artwork (2026-12-14): the featured piece is the
// densest, most sculptural attractor; rows alternate line work and fields.
export const craftCollections: CraftCollection[] = [
  {
    id: 'generative',
    title: 'Generative studies',
    includes: (item) => !!item.genArt,
    rows: [
      { kind: 'feature', studies: ['strange-attractor-ii'] },
      { kind: 'pair', studies: ['flow-field-ii', 'charge-field-iii'] },
      { kind: 'lead', side: 'left', studies: ['strange-attractor-v', 'curl-flow-i'] },
      { kind: 'lead', side: 'right', studies: ['charge-field-ii', 'strange-attractor-ix'] },
      { kind: 'pair', studies: ['flow-field-i', 'strange-attractor-viii'] },
    ],
    sheet: [
      'strange-attractor-iii', 'curl-flow-iii', 'strange-attractor-vi',
      'flow-field-iii', 'strange-attractor-i', 'charge-field-i',
      'strange-attractor-vii', 'curl-flow-ii', 'strange-attractor-iv',
    ],
  },
  // 'world-building', 'motion' and 'experiments' are not study collections:
  // interactive work is presented as exhibit shelves (lib/exhibits.ts), so
  // study numbering, seeds and routes never change when exhibits are added.
  // Seeded or static studies in those mediums would be added here, with
  // approved artwork, and numbered after the existing 18.
]

export interface CraftStudy {
  item: CraftItem
  slug: string
  /** 1-based position across the whole sketchbook, e.g. "01". */
  number: string
}

export interface ComposedCollection {
  collection: CraftCollection
  rows: { row: CraftRow; studies: CraftStudy[] }[]
  sheet: CraftStudy[]
  count: number
}

/** Resolve collections into numbered rows. Unknown or repeated slugs are ignored. */
export function composeCraft(items: CraftItem[] = craftItems, collections: CraftCollection[] = craftCollections): ComposedCollection[] {
  const bySlug = new Map(items.map((item) => [slugify(item.title), item]))
  const used = new Set<string>()
  let n = 0
  const study = (slug: string): CraftStudy | null => {
    const item = bySlug.get(slug)
    if (!item || used.has(slug)) return null
    used.add(slug)
    return { item, slug, number: String(++n).padStart(2, '0') }
  }
  const out: ComposedCollection[] = []
  for (const collection of collections) {
    const members = items.filter(collection.includes).map((item) => slugify(item.title))
    const member = new Set(members)
    const rows: ComposedCollection['rows'] = []
    for (const row of collection.rows) {
      if (!row.studies.every((slug) => member.has(slug) && !used.has(slug))) continue
      rows.push({ row, studies: row.studies.map((slug) => study(slug)!) })
    }
    const rest = [...(collection.sheet ?? []), ...members].filter((slug, i, all) => member.has(slug) && all.indexOf(slug) === i)
    const sheet = rest.map(study).filter((s): s is CraftStudy => !!s)
    const count = rows.reduce((sum, r) => sum + r.studies.length, 0) + sheet.length
    if (count) out.push({ collection, rows, sheet, count })
  }
  return out
}

/** Study number by slug, shared by the gallery captions and the study view. */
export function craftStudyNumbers(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const c of composeCraft()) for (const s of [...c.rows.flatMap((r) => r.studies), ...c.sheet]) out[s.slug] = s.number
  return out
}

// One representative from each published family. Keep the sculptural feature
// and its support geometry; fewer attractors is less simultaneous work, not an
// algorithmic optimization. Numbers always come from the complete collection.
export const craftSelection = ['strange-attractor-ii', 'flow-field-ii', 'charge-field-iii', 'curl-flow-i'] as const
export function composeCraftSelection(): ComposedCollection {
  const full = composeCraft()[0]
  const studies = [...full.rows.flatMap(r => r.studies), ...full.sheet]
  const selected = craftSelection.map(slug => studies.find(s => s.slug === slug)!)
  return { collection: full.collection, count: full.count,
    rows: [{ row: { kind: 'feature', studies: [selected[0].slug] }, studies: [selected[0]] }],
    sheet: selected.slice(1) }
}

/** Hex seed annotation used by captions, URLs and the study view. */
export const seedHex = (seed: number) => (seed >>> 0).toString(16).padStart(6, '0')

/** A `?seed=` query value (hex) as an unsigned seed, or null when invalid. */
export function parseSeed(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[0-9a-f]{1,8}$/i.test(value)) return null
  return parseInt(value, 16) >>> 0
}
