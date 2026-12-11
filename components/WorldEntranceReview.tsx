import {useState} from 'react'

// Explicit snapshots share the runtime; no inspector polling or second clock.
export default function WorldEntranceReview({runtime}:{runtime:{current:unknown}}){
  const [snapshot,setSnapshot]=useState<unknown>(null)
  const api=()=>runtime.current as {inspectEntrance?:()=>unknown;replayEntrance?:()=>Promise<boolean>;skipEntrance?:()=>void}
  const diagnostics=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('diagnostics')==='1'
  return <div data-entrance-review style={{position:'fixed',right:18,bottom:88,zIndex:30,fontSize:12,fontFamily:'inherit'}}>
    <button style={{font:'inherit',color:'var(--colors-gray11)',background:'var(--colors-gray1)',border:'1px solid var(--colors-gray5)',borderRadius:20,padding:'8px 13px',cursor:'pointer'}} onClick={async()=>{await api()?.replayEntrance?.();setSnapshot(api()?.inspectEntrance?.())}}>Replay welcome</button>
    {diagnostics&&<details style={{maxWidth:350,maxHeight:'55vh',overflow:'auto',background:'var(--colors-gray1)',padding:10}}>
      <summary>Welcome diagnostics</summary>
      <p><button onClick={()=>{api()?.skipEntrance?.();setSnapshot(api()?.inspectEntrance?.())}}>Skip welcome</button>{' '}
        <button onClick={()=>setSnapshot(api()?.inspectEntrance?.())}>Inspect welcome</button></p>
      <pre style={{whiteSpace:'pre-wrap',fontSize:10}}>{JSON.stringify(snapshot,null,2)}</pre>
    </details>}
  </div>
}
