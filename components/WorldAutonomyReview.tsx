import {useState} from 'react'

// Explicit snapshots only: no React render loop or production inspector.
export default function WorldAutonomyReview({runtime}:{runtime:{current:unknown}}){
  const [snapshot,setSnapshot]=useState<unknown>(null),[busy,setBusy]=useState(false),[seed,setSeed]=useState('1')
  const api=()=>runtime.current as {inspectAutonomy?:()=>unknown;advanceAutonomy?:(seconds:number)=>Promise<unknown>}
  async function advance(seconds:number){setBusy(true);try{setSnapshot(await api()?.advanceAutonomy?.(seconds))}finally{setBusy(false)}}
  return <details style={{position:'fixed',right:16,top:70,zIndex:30,width:'min(386px, calc(100vw - 32px))',boxSizing:'border-box',maxHeight:'65vh',overflow:'auto',padding:12,background:'var(--colors-loContrast, #fafafa)',color:'var(--colors-hiContrast, #222)',border:'1px solid #aaa',fontSize:12}}>
    <summary>Autonomy inspector · preview</summary>
    <p>Restart with a seed to repeat intention choices. Accelerate using the existing world update.</p>
    <label>Seed <input aria-label="autonomy seed" type="number" value={seed} onChange={e=>setSeed(e.target.value)} style={{width:70}} /></label>{' '}
    <button disabled={busy} onClick={()=>{const url=new URL(location.href);url.searchParams.set('seed',seed);location.assign(url)}}>Restart</button>
    <p><button disabled={busy} onClick={()=>setSnapshot(api()?.inspectAutonomy?.())}>Inspect</button>{' '}
      <button disabled={busy} onClick={()=>advance(60)}>+1 minute</button>{' '}
      <button disabled={busy} onClick={()=>advance(600)}>+10 minutes</button></p>
    <pre style={{whiteSpace:'pre-wrap',fontSize:10}}>{busy?'Simulating…':JSON.stringify(snapshot,null,2)}</pre>
  </details>
}
