// Edit this list to reorder the guided highlights, or swap the highlight
// flags to feature other projects. The anchor is the original six-stop lab's
// location. The coast uses three spaced-out stops on the same streets.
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
    anchor: 'bay-rail', district: 'waterfront', highlight: true, title: 'Hulu on Disney+', art: 'streaming',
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
    anchor: 'pier-shed', district: 'waterfront', highlight: false, title: 'NVIDIA', art: 'nvidia',
    role: 'Consultant',
    date: '2025–2026',
    more: 'Ops Data Platform Build',
    link: '/work',
  },
  {
    anchor: 'shop', district: 'lane', highlight: false, title: 'Streets Ahead', art: 'streets',
    role: 'Technical Consultant',
    date: '2021',
    more: 'Shopify Storefront Build',
    link: 'https://streetsaheadinc.com',
  },
].map(({role,...story})=>({ ...story, subtitle:`${role} · ${story.date}` }))

// Keep existing lab and journey placements independent of the edit order.
const order = ['hill-wall','pier-shed','bay-rail','shop','viaduct','cinema']
export const stops = order.map(id=>stories.find(s=>s.anchor===id))
export const highlights = stories.filter(s=>s.highlight)
// Spread the featured panels along the loop, keeping the last one at the cinema.
const slots = highlights.map((_,i)=>Math.ceil((i+1)*stops.length/highlights.length)-1)
const other = stories.filter(s=>!s.highlight)
export const coastPanels = stops.map(({anchor,district},i)=>{
  const story = highlights[slots.indexOf(i)] ?? other.shift()
  return { ...story,anchor,district }
})
