import { useState } from 'react'
import styles from './WorldBehaviorReview.module.css'

type Options = {kind:string;height:number;dir:number;mirror:boolean;seat:boolean;mode?:string;dark?:boolean;guides?:boolean}
type Actions = {reviewTraversal?:(options:Options)=>Promise<boolean>;clearTraversalReview?:()=>void;setPaused:(value:boolean)=>void}

export default function WorldTraversalReview({runtime,ready,paused,supported=false,embedded=false}:{runtime:React.MutableRefObject<(Actions & object)|null>;ready?:boolean;paused?:boolean;supported?:boolean;embedded?:boolean}) {
  const [kind,setKind]=useState('driftwood'),[height,setHeight]=useState(supported?21:10),[dir,setDir]=useState(1),[mirror,setMirror]=useState(false)
  const [dark,setDark]=useState(false),[guides,setGuides]=useState(false),[loading,setLoading]=useState(false)
  const [notice,setNotice]=useState(supported?'Supported traversal geometry candidate. Normal Home keeps low hops.':'Stepping candidate for motion review. Normal Home keeps low hops.')
  const run=async(seat:boolean,mode='cross')=>{
    setLoading(true)
    try{const ok=await runtime.current?.reviewTraversal?.({kind,height,dir,mirror,seat,mode,dark,guides})
      setNotice(ok?'Temporary fixture prepared. Unsuitable contacts keep ordinary hops/falls.':'The review could not start; check geometry or retry artwork loading.')
    }finally{setLoading(false)}
  }
  return <aside className={styles.review} style={embedded?{position:'static',width:'100%'}:undefined} aria-label="traversal review">
    <details open>
      <summary>traversal review</summary>
      <div><label>object <select aria-label="traversal object" value={kind} onChange={e=>setKind(e.target.value)}><option value="driftwood">driftwood</option><option value="boulder">rock</option></select></label>
        <label>surface <select aria-label="traversal height" value={height} onChange={e=>setHeight(Number(e.target.value))}>{(supported?[10,12,20,20.5,21,21.5,30]:[10,12,20]).map(h=><option key={h} value={h}>{h}px · {h<=12?'step':h>=21&&h<=21.5?'supported candidate':'hop/fall'}</option>)}</select></label>
        <label>direction <select aria-label="traversal direction" value={dir} onChange={e=>setDir(Number(e.target.value))}><option value={1}>left → right</option><option value={-1}>right → left</option></select></label>
        <label><input type="checkbox" checked={mirror} onChange={e=>setMirror(e.target.checked)} /> mirror object</label></div>
      {supported&&<div><label><input type="checkbox" checked={dark} onChange={e=>setDark(e.target.checked)} /> dark artwork</label><label><input type="checkbox" checked={guides} onChange={e=>setGuides(e.target.checked)} /> contact markers</label></div>}
      <div><button disabled={!ready||loading} onClick={()=>run(false)}>cross object</button><button disabled={!ready||loading} onClick={()=>run(true)}>sit on object</button>
        {supported&&<><button disabled={!ready||loading} onClick={()=>run(false,'up')}>climb only</button><button disabled={!ready||loading} onClick={()=>run(false,'down')}>descend only</button></>}
        <button disabled={!ready} onClick={()=>runtime.current?.setPaused(!paused)}>{paused?'resume demo':'pause demo'}</button>
        <button disabled={!ready} onClick={()=>{runtime.current?.clearTraversalReview?.();setNotice('Saved scenery restored.')}}>clear fixture</button></div>
      <p>{notice}</p><p>Fixtures temporarily replace colliding props in this view and are never saved. Preparing a demo starts playback. Pausing cancels traversal safely. {supported&&'Dark artwork is local to this review; the site remains light.'}</p>
    </details>
  </aside>
}
