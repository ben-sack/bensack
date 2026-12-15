const abortError=()=>Object.assign(new Error('World assets disposed'),{name:'AbortError'})

// Instance-owned decoded images: URL de-duplication, retry after failure and no
// process-global cache that keeps prior routes' atlases alive indefinitely.
export class WorldAssets {
  constructor({signal,createImage=()=>new Image(),fetchJSON=async(url,signal)=>{
    const response=await fetch(url,{signal})
    if(!response.ok)throw Error('Unable to load '+url)
    return response.json()
  }}={}) {
    this.signal=signal;this.createImage=createImage;this.fetchJSON=fetchJSON
    this.images=new Map();this.manifests=new Map();this.owners=new Set();this.disposed=false
    this.counts={manifestHits:0,manifestMisses:0,imageHits:0,imageMisses:0,decoded:0}
  }
  // Diagnostics only: retained entries are bounded by the unique URLs this owner admitted.
  stats(){return {...this.counts,manifests:this.manifests.size,images:this.images.size,owners:this.owners.size,disposed:this.disposed}}
  // Estimated decoded footprint of currently referenced images, NOT measured
  // resident/native memory. The browser may share or purge decoded surfaces.
  resources(){
    const images=[...new Set([...this.images.values()].map(entry=>entry.image))]
    return {referencedImages:images.length,estimatedRGBABytes:images.reduce((sum,image)=>sum+(image.naturalWidth||0)*(image.naturalHeight||0)*4,0)}
  }
  live(){if(this.disposed||this.signal?.aborted)throw abortError()}
  manifest(url){
    this.live()
    if(this.manifests.has(url))this.counts.manifestHits++
    else{
      this.counts.manifestMisses++
      this.manifests.set(url,this.fetchJSON(url,this.signal).then(value=>{this.live();return value}).catch(error=>{this.manifests.delete(url);throw error}))
    }
    return this.manifests.get(url)
  }
  image(url){
    this.live()
    if(this.images.has(url))this.counts.imageHits++
    else{
      this.counts.imageMisses++
      const image=this.createImage();image.src=url
      const ready=image.decode().then(()=>{this.live();this.counts.decoded++;return image}).catch(error=>{this.images.delete(url);throw error})
      this.images.set(url,{image,ready})
    }
    return this.images.get(url).ready
  }
  own(renderer){this.live();this.owners.add(renderer);return renderer}
  release(renderer){this.owners.delete(renderer);renderer.images=Array.isArray(renderer.images)?[]:{}}
  dispose(){
    if(this.disposed)return
    this.disposed=true
    for(const renderer of this.owners){renderer.images=Array.isArray(renderer.images)?[]:{};renderer.cache?.clear()}
    // Drop references instead of mutating decoded image sources. Changing src
    // on retired HTMLImageElements can enqueue new loader work during SPA GC.
    this.images.clear();this.manifests.clear();this.owners.clear()
  }
}

// Parsed sprite manifests, kept for the page's lifetime. Static hosting serves
// them `max-age=0, must-revalidate`, so a remounted document actor otherwise
// waits on sequential revalidation round trips (~90 ms each live) before its
// first pose even though its atlases are still in the memory image cache.
// Bounded by the fixed manifest URLs (~100 KB of JSON; never images). Callers get
// a structured clone, so runtimes never share mutable manifest state.
const manifestMemo=new Map()
export function memoizedFetchJSON(fetchJSON=async(url,signal)=>{
  const response=await fetch(url,{signal})
  if(!response.ok)throw Error('Unable to load '+url)
  return response.json()
}) {
  return async(url,signal)=>{
    if(manifestMemo.has(url))return structuredClone(manifestMemo.get(url))
    const value=await fetchJSON(url,signal)
    // A disposed owner's late result never populates page-wide state.
    if(signal?.aborted)return value
    if(!manifestMemo.has(url))manifestMemo.set(url,value)
    return structuredClone(manifestMemo.get(url))
  }
}
export const manifestMemoStats=()=>({entries:manifestMemo.size})

// Constructors in the frozen prototypes eagerly decode every URL. These small
// factories reuse their rendering methods with explicitly owned, staged assets.
export function atlasRenderer(Renderer,manifest,urls,assets,theme=false) {
  const renderer=assets.own(Object.assign(Object.create(Renderer.prototype),{m:manifest,images:[null,null]}))
  renderer.ensureTheme=async dark=>{
    const index=dark?1:0
    if(!renderer.images[index]){const image=await assets.image(urls[index]);assets.live();renderer.images[index]=image}
  }
  renderer.ready=renderer.ensureTheme(theme).catch(error=>{assets.release(renderer);throw error})
  return renderer
}
export function imageMapRenderer(Renderer,manifest,urls,assets,extra={}) {
  const renderer=assets.own(Object.assign(Object.create(Renderer.prototype),{manifest,images:{},cache:new Map(),...extra}))
  renderer.ensure=async(names,theme)=>Promise.all([...new Set(names)].map(async name=>{
    const asset=manifest.assets[name],key=name+'-'+theme
    if(asset&&!renderer.images[key]){const image=await assets.image(urls[asset[theme]]);assets.live();renderer.images[key]=image}
  }))
  return renderer
}
export function coastalRenderer(Renderer,manifest,urls,assets) {
  const renderer=assets.own(Object.assign(Object.create(Renderer.prototype),{manifest,images:{}}))
  renderer.ensure=async theme=>Promise.all(Object.entries(urls).filter(([key])=>key.endsWith('-'+theme)).map(async([key,url])=>{
    if(!renderer.images[key]){const image=await assets.image(url);assets.live();renderer.images[key]=image}
  }))
  return renderer
}
