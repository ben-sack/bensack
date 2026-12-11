import { useState } from 'react'
import styles from './WorldBehaviorReview.module.css'

type Actions = {
  requestAction: (name: string, options?: Record<string, unknown>) => Promise<boolean>
  spawnProp: (kind: string) => Promise<boolean>
  cancelAction: () => void
  clearProp: () => void
  addReviewRock: () => void
}
export type BehaviorStatus = { owner?: string; pending?: string; phase?: string; status?: string; prop?: { state: string }; completed?: number }
// Local opt-in review tools only: /world-preview?behaviors=1.
export default function WorldBehaviorReview({ runtime, status, paused, selected, children }: { runtime: React.MutableRefObject<(Actions & object) | null>; status?: BehaviorStatus; paused?: boolean; selected?: string; children?:React.ReactNode }) {
  const [weight, setWeight] = useState('medium')
  const [bowFacing,setBowFacing]=useState('')
  const action = (name: string, options = {}) => runtime.current?.requestAction(name, options)
  return <aside className={styles.review} aria-label="behavior review" style={children?{maxHeight:'calc(100dvh - 24px)',overflowY:'auto'}:undefined}>
    <details>
      <summary>behavior review</summary>
      <p>Resume the world, then stand on clear ground. Actions stay manual.</p>
      <div>{['greet', 'wave', 'think', 'stretch'].map(name => <button key={name} disabled={paused} onClick={() => action(name)}>{name}</button>)}
        <label>orientation <select defaultValue="" aria-label="review orientation clip" onChange={e => { if (e.target.value) action(e.target.value); e.target.value = '' }}><option value="">choose clip</option>{['turnTowardViewer', 'frontIdle', 'frontWaveStart', 'frontWaveLoop', 'frontWaveEnd', 'turnAwayFromViewer'].map(name => <option key={name}>{name}</option>)}</select></label></div>
      <div><button onClick={() => runtime.current?.addReviewRock()}>add tall rock</button>
        <label>weight <select value={weight} onChange={e => setWeight(e.target.value)}><option value="light">light</option><option value="medium">medium</option><option value="heavy">immovable</option></select></label>
        {['push', 'pull'].map(name => <button key={name} disabled={paused} onClick={() => action(name, { index: selected?.startsWith('rocks:') ? Number(selected.slice(6)) : undefined, weight })}>{name}</button>)}</div>
      <div>{['stick', 'pebble'].map(kind => <button key={kind} disabled={paused} onClick={() => runtime.current?.spawnProp(kind)}>add {kind}</button>)}
        {['pickup', 'place', 'throw', 'fetch'].map(name => <button key={name} disabled={paused} onClick={() => action(name)}>{name}</button>)}</div>
      <div>{[['playBow','play bow + wag'],['dogStretch','stretch Andy'],['inviteFetch','invite fetch']].map(([name,label])=><button key={name} disabled={paused} onClick={()=>action(name,bowFacing?{facing:Number(bowFacing)}:{})}>{label}</button>)}<label>Andy direction <select aria-label="Andy bow direction" value={bowFacing} onChange={e=>setBowFacing(e.target.value)}><option value="">current</option><option value="-1">left</option><option value="1">right</option></select></label></div>
      <p>Bow on clear ground with room for Andy’s paws. Stretch can wake him; invitations always face Ben.</p>
      <p>After pickup, tap clear ground to carry. Use customize world to select a tall rock, then close editing before pushing or pulling. Added rocks remain editable and removable.</p>
      <div><button onClick={() => runtime.current?.cancelAction()}>cancel action</button><button onClick={() => runtime.current?.clearProp()}>clear prop</button></div>
      <output aria-live="polite">{status?.status || 'ready'} · {status?.phase || 'idle'}{status?.prop ? ' · '+status.prop.state : ''}{status?.completed ? ' · fetches '+status.completed : ''}</output>
    </details>
    {children}
  </aside>
}
