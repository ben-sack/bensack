import { useState } from 'react'
import styles from './WorldBehaviorReview.module.css'

type Options = {kind:string;height:number;dir:number;mirror:boolean;seat:boolean}
type Actions = {reviewTraversal?:(options:Options)=>Promise<boolean>;clearTraversalReview?:()=>void;setPaused:(value:boolean)=>void}

export default function WorldTraversalReview({runtime,ready,paused}:{runtime:React.MutableRefObject<(Actions & object)|null>;ready?:boolean;paused?:boolean}) {
  const [kind,setKind]=useState('driftwood'),[height,setHeight]=useState(10),[dir,setDir]=useState(1),[mirror,setMirror]=useState(false)
  const [notice,setNotice]=useState('Stepping candidate for motion review. Normal Home keeps low hops.')
  const run=async(seat:boolean)=>{
    const ok=await runtime.current?.reviewTraversal?.({kind,height,dir,mirror,seat})
    setNotice(ok?'Temporary fixture: cross up and down, or sit and wait for the return to ground.':'The review could not start.')
  }
  return <aside className={styles.review} aria-label="traversal review">
    <details open>
      <summary>traversal review</summary>
      <div><label>object <select aria-label="traversal object" value={kind} onChange={e=>setKind(e.target.value)}><option value="driftwood">driftwood</option><option value="boulder">rock</option></select></label>
        <label>surface <select aria-label="traversal height" value={height} onChange={e=>setHeight(Number(e.target.value))}>{[10,12,20].map(h=><option key={h} value={h}>{h}px · {h===20?'low hop':'step'}</option>)}</select></label>
        <label>direction <select aria-label="traversal direction" value={dir} onChange={e=>setDir(Number(e.target.value))}><option value={1}>left → right</option><option value={-1}>right → left</option></select></label>
        <label><input type="checkbox" checked={mirror} onChange={e=>setMirror(e.target.checked)} /> mirror object</label></div>
      <div><button disabled={!ready} onClick={()=>run(false)}>cross object</button><button disabled={!ready} onClick={()=>run(true)}>sit on object</button>
        <button disabled={!ready} onClick={()=>runtime.current?.setPaused(!paused)}>{paused?'resume demo':'pause demo'}</button>
        <button disabled={!ready} onClick={()=>{runtime.current?.clearTraversalReview?.();setNotice('Saved scenery restored.')}}>clear fixture</button></div>
      <p>{notice}</p><p>Fixtures temporarily replace colliding props in this view and are never saved. Preparing a demo starts playback. Pausing cancels the current step safely.</p>
    </details>
  </aside>
}
