import {useRef,useState} from 'react'
import {PREVIEW_ANIMATIONS,previewAnimation,previewPhaseLabel} from '../lib/world/preview-config.mjs'
import styles from './WorldPreviewControls.module.css'

type HomeInspection={welcome:{phase:string;mode:string;age:number;total:number;reason:string;handoffs:number;phases:string[];arrival:{x:number;start:number;ben:number|null;compatible:boolean;progress:number;reason?:string}|null;visible:{ben:boolean;andy:boolean}}|null;owner:string;ben:{x:number;facing:number;state:string;visible:boolean}|null;andy:{x:number;facing:number;state:string;visible:boolean}|null;reveal:{active:boolean;progress:number};assets:{manifestHits:number;manifestMisses:number;imageHits:number;imageMisses:number;decoded:number;images:number};lifecycle:{suspends:number;resumes:number;suspended:boolean;scheduler:boolean};claim:{claimed:boolean;homeWelcome:boolean};tuning:{environmentHold:number;preBenHold:number}|null}
export type PreviewOverview={phase?:string;complete?:boolean;take?:string|null;busy?:boolean;message?:string;autonomy?:boolean;rate?:number;reducedMotion?:boolean;editing?:boolean;compact?:boolean;frame?:string;owner?:string;reason?:string;petEligibility?:string;actor?:{x:number;y:number;scale:number;state:string;time:number}}
type Status={ready?:boolean;paused?:boolean;scene?:string;destination?:string;error?:string;preview?:PreviewOverview}
type PreviewAPI={inspectHome?:()=>HomeInspection;skipEntrance?:()=>void;resetWelcomeClaim?:()=>boolean;runPreview?:(id:string,options:Record<string,unknown>)=>Promise<boolean>;stopPreview?:()=>void;pausePreview?:(value:boolean)=>boolean;stepPreview?:()=>boolean;setPreviewRate?:(rate:number)=>void;setPreviewAutonomy?:(value:boolean)=>void;inspectPreview?:()=>PreviewOverview;setScene?:(scene:string)=>Promise<void>;advanceAutonomy?:(seconds:number)=>Promise<{seconds:number;planner:{intention:string}}|null>}
function Icon({name}:{name:'play'|'pause'|'close'|'sliders'|'step'|'stop'}){
 return <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{name==='play'?<path d="m7 4 9 6-9 6Z" fill="currentColor" stroke="none"/>:name==='pause'?<><path d="M7 5v10M13 5v10" strokeWidth="3"/></>:name==='close'?<path d="m5 5 10 10M15 5 5 15"/>:name==='step'?<><path d="m5 5 7 5-7 5Z"/><path d="M15 5v10"/></>:name==='stop'?<rect x="5" y="5" width="10" height="10" rx="1"/>:<><path d="M4 5h12M4 10h12M4 15h12"/><path d="M7 3v4M13 8v4M8 13v4" strokeWidth="3"/></>}</svg>
}
const number=(v:number|undefined,digits=1)=>v===undefined?'—':v.toFixed(digits)
function welcomeReason(reason?:string){
 if(reason?.includes('foreground gap'))return 'This window is too short for the dock-to-landscape walk. Make it taller and replay.'
 if(reason?.includes('corridor'))return 'Scenery blocks a safe entrance. Try another scene or adjust the layout.'
 if(reason?.includes('without pet'))return 'Welcome complete. Andy was not available for a safe pet interaction.'
 if(reason&&reason!=='completed')return 'Welcome stopped safely. Replay when the scene is ready.'
 return null
}
export default function WorldPreviewControls({runtime,status,onRestart}:{runtime:{current:unknown};status:Status;onRestart:(seed:number)=>void}){
 const [open,setOpen]=useState(()=>typeof window!=='undefined'&&window.innerWidth>=720&&window.innerHeight>=600)
 const [selected,setSelected]=useState('homeWelcome'),[direction,setDirection]=useState('0'),[played,setPlayed]=useState(false),[busy,setBusy]=useState(false)
 const [object,setObject]=useState('driftwood'),[height,setHeight]=useState('21'),[mirror,setMirror]=useState(false),[dark,setDark]=useState(false),[guides,setGuides]=useState(false)
 const [environmentHold,setEnvironmentHold]=useState('0.6'),[preBenHold,setPreBenHold]=useState('0.8'),[home,setHome]=useState<HomeInspection|null>(null),[claimNote,setClaimNote]=useState('')
 const [staged,setStaged]=useState(false),[posture,setPosture]=useState('idle'),[snapshot,setSnapshot]=useState<PreviewOverview|null>(null)
 const [seed,setSeed]=useState(()=>typeof window!=='undefined'?new URLSearchParams(window.location.search).get('seed')||'1':'1'),[simulation,setSimulation]=useState('')
 const launch=useRef<HTMLButtonElement>(null),request=useRef(0)
 const api=()=>runtime.current as PreviewAPI|null,s=status.preview,recipe=previewAnimation(selected)!,loading=busy||s?.busy
 const unavailable=!status.ready||!!status.destination||!!s?.editing||!!s?.reducedMotion
 const contact=recipe.kind==='traversal',study=recipe.kind==='study',needsRoom=(contact||study)&&s?.compact
 const phase=!status.ready?'Loading world':loading?'Preparing artwork':status.paused?'Paused':s?.complete?'Take complete':previewPhaseLabel(s?.phase)
 const feedback=s?.take==='welcome'&&s.complete?welcomeReason(s.reason):null
 const close=()=>{setOpen(false);launch.current?.focus()}
 async function play(){const ticket=++request.current;setBusy(true);setSnapshot(null)
  try{const ok=await api()?.runPreview?.(selected,{direction:Number(direction),staged,posture,object,height:Number(height),mirror,dark,guides,environmentHold:Number(environmentHold),preBenHold:Number(preBenHold)});if(ticket===request.current&&ok)setPlayed(true)}
  finally{if(ticket===request.current)setBusy(false)}
 }
 async function advance(seconds:number){const ticket=++request.current;setBusy(true);try{const result=await api()?.advanceAutonomy?.(seconds);if(result&&ticket===request.current)setSimulation('Advanced '+Math.round(result.seconds)+' seconds. Current intention: '+result.planner.intention+'.')}finally{if(ticket===request.current)setBusy(false)}}
 function restart(){request.current++;setBusy(false);setSnapshot(null);setPlayed(false);setSimulation('');onRestart(Math.max(1,Math.min(4294967295,Number(seed)||1)))}
 function stop(){request.current++;setBusy(false);api()?.stopPreview?.();setSnapshot(null)}
 return <div data-world-preview-controls data-entrance-review className={styles.root} onKeyDown={e=>{if(e.key==='Escape'&&open){e.stopPropagation();close()}}}>
  <button ref={launch} className={styles.launcher} aria-expanded={open} aria-controls="world-preview-panel" onClick={()=>setOpen(!open)}><Icon name="sliders"/>Preview controls<span className={styles.dev}>dev</span></button>
  {open&&<aside id="world-preview-panel" className={styles.panel} aria-label="Dev controls">
   <header className={styles.header}><div><span className={styles.eyebrow}>Animation workspace</span><h2>Dev</h2></div><button className={styles.iconButton} onClick={close} aria-label="Hide preview controls" title="Hide controls · Esc"><Icon name="close"/></button></header>
    <div className={styles.status} role="status"><span className={status.paused?styles.pausedDot:styles.dot}/><strong>{phase}</strong><span>{status.paused?previewPhaseLabel(s?.phase):s?.owner&&s.owner!=='None'?s.owner:'Shared world runtime'}</span></div>
   <div className={styles.body}>

    {status.error&&<p className={styles.warning}>{status.error}</p>}
    {s?.reducedMotion&&<p className={styles.warning}>Reduced motion is enabled on this device. Live animation playback is disabled.</p>}
    {s?.editing&&<p className={styles.warning}>Finish customizing the world before starting an animation.</p>}
    <section className={styles.section} aria-label="Animation selection">
     <label className={styles.label} htmlFor="preview-animation">Animation library</label>
     <select id="preview-animation" value={selected} onChange={e=>{stop();setSelected(e.target.value);setPlayed(false)}}>
      {Array.from(new Set(PREVIEW_ANIMATIONS.map(a=>a.group))).map(group=><optgroup key={group} label={group}>{PREVIEW_ANIMATIONS.filter(a=>a.group===group).map(a=><option key={a.id} value={a.id} disabled={!!a.unavailable}>{a.label}</option>)}</optgroup>)}
     </select>
     <div className={styles.description}><span>{recipe.duration}</span><p>{recipe.description}</p></div>
     <div className={styles.fields}>
      <label>Direction<select aria-label="Animation direction" value={direction} onChange={e=>{setDirection(e.target.value);setStaged(e.target.value!=='0')}}><option value="0">Automatic</option><option value="-1">Left</option><option value="1">Right</option></select></label>
      <label>Scene<select aria-label="Preview scene" disabled={!status.ready||loading} value={status.destination||status.scene||'coastal'} onChange={e=>{stop();api()?.setScene?.(e.target.value)}}><option value="coastal">Beach</option><option value="alpine">Alpine</option></select></label>
     </div>
     {selected==='welcome'&&direction!=='0'&&<div className={styles.setup}><label className={styles.check}><input type="checkbox" checked={staged} onChange={e=>setStaged(e.target.checked)}/>Stage Andy for this direction</label>{staged&&<label>Andy starts<select aria-label="Andy starting posture" value={posture} onChange={e=>setPosture(e.target.value)}><option value="idle">Standing</option><option value="sit">Sitting</option><option value="sleep">Sleeping</option></select></label>}</div>}
     {recipe.kind==='homeWelcome'&&<div className={styles.setup}><div className={styles.fields}>
      <label>Environment hold<select aria-label="Environment hold" value={environmentHold} onChange={e=>setEnvironmentHold(e.target.value)}>{['0','0.4','0.6','0.8','1.2'].map(v=><option key={v} value={v}>{v} s{v==='0.6'?' · default':''}</option>)}</select></label>
      {selected==='homeWelcome'&&<label>Pause before Ben<select aria-label="Pause before Ben" value={preBenHold} onChange={e=>setPreBenHold(e.target.value)}>{['0.5','0.8','1.2','1.6'].map(v=><option key={v} value={v}>{v} s{v==='0.8'?' · default':''}</option>)}</select></label>}
     </div></div>}
     {contact&&<div className={styles.setup}>
      <div className={styles.fields}><label>Object<select aria-label="Preview object" value={object} onChange={e=>setObject(e.target.value)}><option value="driftwood">Driftwood</option><option value="boulder">Rock</option></select></label><label>Height<select aria-label="Preview surface height" value={height} onChange={e=>setHeight(e.target.value)}>{[10,12,20,20.5,21,21.5,30].map(h=><option key={h} value={h}>{h}px · {h<=12?'step':h>=21&&h<=21.5?'supported':'fallback'}</option>)}</select></label></div>
      <label className={styles.check}><input type="checkbox" checked={mirror} onChange={e=>setMirror(e.target.checked)}/>Mirror the object</label>
      <label className={styles.check}><input type="checkbox" checked={guides} onChange={e=>setGuides(e.target.checked)}/>Show contact markers</label>
      <label className={styles.check}><input type="checkbox" checked={dark} onChange={e=>setDark(e.target.checked)}/>Review dark artwork</label>
     </div>}
     {needsRoom&&<p className={styles.warning}>This take needs a window at least 640 × 520. Widen the preview and retry.</p>}

     <p className={styles.hint}>{recipe.kind==='homeWelcome'?'Review replay: never reads or consumes Home’s once-per-session claim.':selected==='welcome'?'Uses the real dock and Andy’s current position.':'Stages a clear, temporary take. Your saved scenery is kept.'}</p>
     {feedback?<p className={styles.warning}>{feedback}</p>:s?.message&&<p className={styles.message}>{s.complete?(previewAnimation(s.take)?.label??'Take')+' complete.':s.message}</p>}
    </section>
    <section className={styles.section} aria-label="Playback controls"><h3>Playback</h3>

     <label className={styles.speed}>Playback speed<select aria-label="Playback speed" value={s?.rate??1} onChange={e=>api()?.setPreviewRate?.(Number(e.target.value))}><option value={1}>1× · normal</option><option value={.5}>0.5× · slow</option><option value={.25}>0.25× · very slow</option></select></label>
     <label className={styles.check}><input type="checkbox" disabled={!status.ready||loading} checked={s?.autonomy??false} onChange={e=>api()?.setPreviewAutonomy?.(e.target.checked)}/>Autonomous life between takes</label>
     <p className={styles.hint}>Pause holds the current pose. Step advances the existing simulation by one frame. Hide this panel to watch the full scene.</p>
    </section>
    <details className={styles.inspector}><summary>Inspect current take</summary><p>Refresh for the exact frame, position and scale. Values stay still while you inspect them.</p><button onClick={()=>setSnapshot(api()?.inspectPreview?.()??null)} disabled={!status.ready}>Refresh details</button>{snapshot&&<dl><dt>Stage</dt><dd>{previewPhaseLabel(snapshot.phase)}</dd><dt>Controller</dt><dd>{snapshot.owner}</dd><dt>Frame</dt><dd><code>{snapshot.frame||'—'}</code></dd><dt>Screen position</dt><dd>{number(snapshot.actor?.x)}, {number(snapshot.actor?.y)} px</dd><dt>Render scale</dt><dd>{number(snapshot.actor?.scale,3)}×</dd><dt>Simulation time</dt><dd>{number(snapshot.actor?.time,3)} s</dd>{snapshot.take==='welcome'&&<><dt>Pet eligibility</dt><dd>{snapshot.petEligibility}</dd></>}</dl>}</details>
    <details className={styles.inspector}><summary>Welcome &amp; lifecycle</summary><p>Ownership, visibility, Andy’s route, asset cache and Home suspension counters. Values refresh on request.</p>
     <div className={styles.transport}><button onClick={()=>setHome(api()?.inspectHome?.()??null)} disabled={!status.ready}>Refresh</button><button onClick={()=>{api()?.skipEntrance?.();setHome(api()?.inspectHome?.()??null)}} disabled={!status.ready}>Skip to autonomous</button></div>
     <div className={styles.transport} style={{marginTop:7}}><button onClick={()=>{const claimed=api()?.resetWelcomeClaim?.();setClaimNote(claimed===false?'Home welcome claim reset for this tab. Visit Home to see the first-visit welcome.':'Claim could not be reset.');setHome(api()?.inspectHome?.()??null)}} disabled={!status.ready}>Reset Home welcome claim</button></div>
     {claimNote&&<p role="status">{claimNote}</p>}
     {home&&<dl><dt>Welcome</dt><dd>{home.welcome?previewPhaseLabel(home.welcome.phase)+' · '+number(home.welcome.age,2)+' s':'—'}{home.welcome?.reason?' · '+home.welcome.reason:''}</dd><dt>Owner</dt><dd>{home.owner}</dd>
      <dt>Visible</dt><dd>Ben {home.ben?.visible?'yes':'no'} · Andy {home.andy?.visible?'yes':'no'}</dd>
      <dt>Andy route</dt><dd>{home.welcome?.arrival?`${number(home.welcome.arrival.start)} → ${number(home.welcome.arrival.x)} · ${Math.round(home.welcome.arrival.progress*100)}%${home.welcome.arrival.compatible?' · dock-compatible':' · no Ben corridor'}`:'—'}</dd>
      <dt>Positions</dt><dd>Ben {number(home.ben?.x)} ({home.ben?.state}) · Andy {number(home.andy?.x)} ({home.andy?.state})</dd>
      <dt>Reveal</dt><dd>{home.reveal.active?Math.round(home.reveal.progress*100)+'%':'complete'}</dd>
      <dt>Asset cache</dt><dd>images {home.assets.imageHits} hits / {home.assets.imageMisses} misses · {home.assets.decoded} decoded · manifests {home.assets.manifestHits}/{home.assets.manifestMisses}</dd>
      <dt>Lifecycle</dt><dd>{home.lifecycle.suspends} suspends · {home.lifecycle.resumes} resumes · scheduler {home.lifecycle.scheduler?'running':'stopped'}</dd>
      <dt>Session claim</dt><dd>{home.claim.claimed?'consumed':'available'}</dd>
      {home.welcome?.phases&&<><dt>Phases</dt><dd><code>{home.welcome.phases.join(' → ')}</code></dd></>}</dl>}
    </details>
    <details className={styles.simulation}><summary>Reproducible simulation</summary><p>Restart with the same seed to repeat the living engine’s choices. Your saved scenery is preserved.</p><div className={styles.seed}><label htmlFor="preview-seed">Random seed</label><input id="preview-seed" type="number" min="1" max="4294967295" value={seed} onChange={e=>setSeed(e.target.value)}/><button onClick={restart} disabled={loading}>Restart world</button></div><div className={styles.transport}><button disabled={unavailable||loading||!s?.autonomy} onClick={()=>advance(60)}>+1 minute of life</button><button disabled={unavailable||loading||!s?.autonomy} onClick={()=>advance(600)}>+10 minutes</button></div>{!s?.autonomy&&<p>Enable autonomous life above to fast-forward its choices.</p>}{simulation&&<p role="status">{simulation}</p>}</details>
    <p className={styles.footer}>Development preview only. Site navigation and saved layouts remain available.</p>
   </div>
   <div className={styles.controls}>
     <div className={styles.playRow}><button className={styles.primary} disabled={unavailable||loading||!!needsRoom||!!recipe.unavailable} onClick={play}><Icon name="play"/>{loading?'Preparing…':played?'Replay animation':'Play animation'}</button><button className={styles.secondary} disabled={!status.ready} onClick={stop}><Icon name="stop"/>Stop</button></div>
     <div className={styles.transport}><button aria-label={status.paused?'resume world':'pause world'} disabled={!status.ready||loading||(!status.paused&&!!s?.reducedMotion)||!!s?.reducedMotion} onClick={()=>api()?.pausePreview?.(!status.paused)}><Icon name={status.paused?'play':'pause'}/>{status.paused?'Resume':'Pause'}</button><button disabled={unavailable||!status.paused||loading} onClick={()=>{api()?.stepPreview?.();setSnapshot(api()?.inspectPreview?.()??null)}}><Icon name="step"/>Step one frame</button></div>
   </div>
  </aside>}
 </div>
}
