export const OBJECT_PRESETS={
  boulder:{layer:'rocks',size:24,opacity:.87,label:'rock'},
  grass:{layer:'ground',size:18,opacity:.58,label:'grass'},
  driftwood:{layer:'rocks',size:39,opacity:.87,label:'driftwood'},
  'coast-grass':{layer:'ground',size:38,opacity:.87,label:'dune grass'},
}
/** @type {Record<string, Array<'cloud'|keyof typeof OBJECT_PRESETS>>} */
export const SCENE_ADDITIONS={
  meadow:['cloud','boulder','grass'],
  alpine:['cloud','boulder','grass'],
  coastal:['cloud','driftwood','coast-grass'],
}
export const scaleLimits=kind=>kind.startsWith('cloud-')?[12,100]:['driftwood','boulder'].includes(kind)?[18,55]:[8,80]
