// The lab and the coast share the same signs. Highlight flags control
// where the coast tour stops, without moving any artwork around town.
// City-only copy overrides for the work and projects in lib/data.ts and lib/exhibits.ts.
// NVIDIA uses Ben's consulting dates. Between Worlds uses the exhibit's debut year.
// Use filler: true and a [filler] comment for any provisional copy.
const stories = [
  {
    anchor: 'viaduct', district: 'downtown', highlight: true, title: 'Databricks', art: 'databricks',
    role: 'Specialist Solutions Architect',
    date: '2025–present',
    more: 'Streaming Architecture · DevOps Pipelines',
    link: '/work',
  },
  {
    anchor: 'shop', district: 'lane', highlight: true, title: 'Hulu on Disney+', art: 'streaming',
    role: 'Senior ML Platform Engineer',
    date: '2024–2025',
    more: 'Recommendation Backend · Real-Time Feature Store',
    link: '/work',
  },
  {
    anchor: 'cinema', district: 'downtown', highlight: true, title: 'Between Worlds', art: 'departure',
    role: 'Graphite Motion Study',
    date: '2026',
    more: 'Porsche 911 Turbo · Pencil to 3D',
    link: '/craft/playground/between-worlds',
  },
  {
    anchor: 'hill-wall', district: 'hill', highlight: false, title: 'Progressive', art: 'progressive',
    role: 'Systems & Data Engineering',
    date: '2018–2022',
    more: 'Cloud Migration · Big Data Platform',
    link: '/work',
  },
  {
    anchor: 'bay-rail', district: 'waterfront', highlight: false, title: 'NVIDIA', art: 'nvidia',
    role: 'Consultant',
    date: '2025–2026',
    more: 'Ops Data Platform Build',
    link: '/work',
  },
  {
    anchor: 'pier-shed', district: 'waterfront', highlight: false, title: 'Streets Ahead', art: 'streets',
    role: 'Technical Consultant',
    date: '2021',
    more: 'Shopify Storefront Build',
    link: 'https://streetsaheadinc.com',
  },
].map(({role,...story})=>({ ...story, subtitle:`${role} · ${story.date}` }))

// Keep existing lab and journey placements independent of the edit order.
const order = ['hill-wall','pier-shed','bay-rail','shop','viaduct','cinema']
export const stops = order.map(id=>stories.find(s=>s.anchor===id))
export const coastPanels = stops
export const highlights = stops.filter(s=>s.highlight)
