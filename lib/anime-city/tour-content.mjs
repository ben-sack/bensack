// Edit this list to reorder the guided highlights, or swap the highlight
// flags to feature other projects. The anchor is the original six-stop lab's
// location. The coast uses three spaced-out stops on the same streets.
// Sources: resume.work and resume.projects (lib/data.ts), lib/exhibits.ts.
// Fig uses its Disney role dates. Between Worlds uses the exhibit's debut year.
// Use filler: true and a [filler] comment for any provisional copy.
const stories = [
  {
    anchor: 'viaduct', district: 'downtown', highlight: true, title: 'Databricks', art: 'databricks',
    subtitle: 'Specialist Solutions Architect  /  2025–',
    date: '2025–present',
    more: 'I work with Fortune 500 manufacturers on Databricks. I help design streaming systems, build the pipelines that deploy them and stabilize workloads already in production.',
    link: '/work',
  },
  {
    anchor: 'bay-rail', district: 'waterfront', highlight: true, title: 'Hulu on Disney+', art: 'streaming',
    subtitle: 'ML platform engineering  /  2024–25',
    date: '2024–2025',
    more: 'As a senior ML platform engineer at Disney Streaming, I built parts of the recommendation backend and the real-time feature store for the Hulu integration on Disney+.',
    link: '/work',
  },
  {
    anchor: 'cinema', district: 'downtown', highlight: true, title: 'Between Worlds', art: 'departure',
    subtitle: 'Graphite  /  Motion & mechanics',
    date: '2026',
    more: 'This study follows a Porsche 911 Turbo as it pulls away. At speed, the pencil contours and hatching give way to a rendered car, all in one continuous drive.',
    link: '/craft/playground/between-worlds',
  },
  {
    anchor: 'hill-wall', district: 'hill', highlight: false, title: 'Progressive', art: 'progressive',
    subtitle: 'Systems & data engineering  /  2018–22',
    date: '2018–2022',
    more: 'I started in systems engineering, managing infrastructure and automating recurring tasks. As a senior data engineer, I led parts of the cloud migration and helped design Progressive’s data platform.',
    link: '/work',
  },
  {
    anchor: 'pier-shed', district: 'waterfront', highlight: false, title: 'Fig', art: 'fig',
    subtitle: 'Disney Streaming  /  Data engineering',
    date: '2022–2024',
    more: 'At Disney Streaming, I built subscriber metrics pipelines for Disney+, Hulu and ESPN. I also designed Fig, a framework teams across the organization adopted to define and deploy pipelines from configuration files.',
    link: '/work',
  },
  {
    anchor: 'shop', district: 'lane', highlight: false, title: 'Streets Ahead', art: 'streets',
    subtitle: 'Shopify  /  Liquid & JavaScript',
    date: '2021',
    more: 'I built the Shopify storefront for Streets Ahead, an American leather goods brand. My work on the store included Liquid templates, JavaScript and technical consulting.',
    link: 'https://streetsaheadinc.com',
  },
]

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
