// Select Home's scene the way a visitor can, in either release state:
// - world play off (WORLD_PLAY_PRODUCTION rollback): the header scene picker;
// - world play on: Tab-reveal the "edit scene" mark, open its panel, choose.
// Returns a page expression; evaluate it with awaitPromise. With settle (the
// default) the panel is closed and focus released, then it waits for the
// mark's idle fade, so the header is back to its resting pixels afterwards.
export const selectHomeScene = (scene, { settle = true } = {}) => `(async()=>{
  const labels=${JSON.stringify(scene === 'coastal' ? ['beach scene', 'coastal scene'] : ['alpine scene', 'forest scene'])}
  const sleep=ms=>new Promise(r=>setTimeout(r,ms))
  const until=async(f,what,ms=10000)=>{const end=performance.now()+ms;for(;;){const v=f();if(v)return v;if(performance.now()>end)throw Error('home scene: '+what);await sleep(25)}}
  const usable=b=>b&&b.getClientRects().length>0&&!b.disabled
  const find=()=>[...document.querySelectorAll('button')].find(b=>labels.includes(b.getAttribute('aria-label'))&&usable(b))
  let button=find(),viaMark=false
  if(!button){
    const picker=document.querySelector('[aria-controls="world-scene-options"]')
    if(picker){if(picker.getAttribute('aria-expanded')!=='true')picker.click()}
    else{
      viaMark=true
      ;(await until(()=>document.querySelector('button[aria-label="edit scene"]'),'edit scene')).focus()
      const mark=await until(()=>document.querySelector('button[aria-controls="world-play-tools"]'),'mark')
      if(document.activeElement!==mark)mark.focus()
      if(mark.getAttribute('aria-expanded')!=='true')mark.click()
    }
    button=await until(find,'scene button')
  }
  button.click()
  if(viaMark&&${settle}){
    const mark=document.querySelector('button[aria-controls="world-play-tools"]')
    if(mark.getAttribute('aria-expanded')==='true')mark.click()
    mark.blur()
    const root=mark.parentElement
    await until(()=>!root.hasAttribute('data-shown')&&getComputedStyle(root).opacity==='0','mark settles',20000)
  }
  return true
})()`
