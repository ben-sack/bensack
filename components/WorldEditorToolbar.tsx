import { forwardRef } from 'react'
import { scaleLimits } from '../lib/world/scene-objects.mjs'
import styles from './WorldPreview.module.css'

export function WorldIcon({ name }: { name: 'pause' | 'play' | 'flip' | 'remove' }) {
  return <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === 'pause' && <path d="M5 3v10M11 3v10" />}
    {name === 'play' && <path d="m5 3 8 5-8 5Z" />}
    {name === 'flip' && <><path d="M8 2v12" strokeDasharray="1 2" /><path d="M2 4v8l4-4ZM14 4v8l-4-4Z" /></>}
    {name === 'remove' && <><path d="M3 4h10M6 4V2h4v2M4 4l.7 10h6.6L12 4M6.5 7v4M9.5 7v4" /></>}
  </svg>
}

type Props = {
  selected?: { kind: string; size: number; mirror: boolean }
  disabled: boolean
  onScale: (size: number) => void
  onFlip: () => void
  onRemove: () => void
}

export default forwardRef<HTMLDivElement, Props>(function WorldEditorToolbar({ selected, disabled, onScale, onFlip, onRemove }, ref) {
  const [min, max] = scaleLimits(selected?.kind || 'grass')
  return <div ref={ref} className={styles.selectionTools} role="group" aria-label="selected scenery" hidden={disabled || !selected}>
    <input className={styles.scale} type="range" aria-label="scale selected object" title="scale" min={min} max={max} step="1" value={selected?.size ?? min} disabled={disabled || !selected} onChange={e => onScale(Number(e.target.value))} />
    <button type="button" aria-label="flip selected object horizontally" title="flip horizontally" aria-pressed={!!selected?.mirror} disabled={disabled || !selected} onClick={onFlip}><WorldIcon name="flip" /></button>
    <button type="button" aria-label="remove selected scenery" title="remove" disabled={disabled || !selected} onClick={onRemove}><WorldIcon name="remove" /></button>
  </div>
})
