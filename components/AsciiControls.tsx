import type { BotEffect, BotScene } from './SignalField'
import { ZONES, ZONE_ORDER } from '../lib/zones'

// The ASCII playground's original control rows (fx · world · buddies), shared
// by the archived homepage (/archive/ascii) and the public playground exhibit
// so both present the same instrument. Markup and styling are the archive's.

export const EFFECTS: { id: BotEffect; label: string }[] = [
  { id: 'clouds', label: 'clouds' },
  { id: 'rain',  label: 'rain'  },
  { id: 'stars', label: 'stars' },
]

// World picker is driven by the zone registry — add a zone in lib/zones.ts and it
// shows up here automatically.
export const SCENES: { id: BotScene; label: string }[] = ZONE_ORDER.map((id) => ({
  id,
  label: ZONES[id].label,
}))

export default function AsciiControls({ effects, onToggleEffect, scene, onScene, onSpawn, onRemove, mobile }: {
  effects: BotEffect[]
  onToggleEffect: (id: BotEffect) => void
  scene: BotScene
  onScene: (id: BotScene) => void
  onSpawn: () => void
  onRemove: () => void
  mobile: boolean
}) {
  return (
    <>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ fontSize: 11, color: 'var(--colors-gray8)', fontFamily: 'var(--fonts-body)', textTransform: 'lowercase', letterSpacing: '0.02em', width: 32 }}>
        fx
      </span>
      {EFFECTS.map(({ id, label }, i) => (
        <span key={id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {i > 0 && <span style={{ color: 'var(--colors-gray6)', fontSize: 11 }}>·</span>}
          <button
            aria-pressed={effects.includes(id)}
            onClick={() => onToggleEffect(id)}
            style={{
              fontSize:       11,
              fontFamily:     'var(--fonts-body)',
              textTransform:  'lowercase',
              letterSpacing:  '0.02em',
              color:          effects.includes(id) ? 'var(--colors-gray12)' : 'var(--colors-gray8)',
              background:     'transparent',
              border:         0,
              cursor:         'pointer',
              padding:        mobile ? '8px 6px' : 0,
              margin:         mobile ? '-8px -6px' : 0,
              transition:     'color 150ms ease',
            }}
          >
            {label}
          </button>
        </span>
      ))}
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 11, color: 'var(--colors-gray8)', fontFamily: 'var(--fonts-body)', textTransform: 'lowercase', letterSpacing: '0.02em', width: 32 }}>
        world
      </span>
      {SCENES.map(({ id, label }, i) => (
        <span key={id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {i > 0 && <span style={{ color: 'var(--colors-gray6)', fontSize: 11 }}>·</span>}
          <button
            aria-pressed={scene === id}
            onClick={() => onScene(id)}
            style={{
              fontSize:       11,
              fontFamily:     'var(--fonts-body)',
              textTransform:  'lowercase',
              letterSpacing:  '0.02em',
              color:          scene === id ? 'var(--colors-gray12)' : 'var(--colors-gray8)',
              background:     'transparent',
              border:         0,
              cursor:         'pointer',
              padding:        mobile ? '8px 6px' : 0,
              margin:         mobile ? '-8px -6px' : 0,
              transition:     'color 150ms ease',
            }}
          >
            {label}
          </button>
        </span>
      ))}
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ fontSize: 11, color: 'var(--colors-gray8)', fontFamily: 'var(--fonts-body)', textTransform: 'lowercase', letterSpacing: '0.02em', width: 32 }}>
        buddies
      </span>
      <span style={{ width: 10, flexShrink: 0 }} />
      <button
        aria-label="add a buddy"
        onClick={onSpawn}
        style={{
          fontSize:       11,
          fontFamily:     'var(--fonts-body)',
          textTransform:  'lowercase',
          letterSpacing:  '0.02em',
          color:          'var(--colors-gray12)',
          background:     'transparent',
          border:         0,
          cursor:         'pointer',
          padding:        mobile ? '8px 6px' : 0,
          margin:         mobile ? '-8px -6px' : 0,
          transition:     'color 150ms ease',
        }}
      >
        +
      </button>
      <span style={{ color: 'var(--colors-gray6)', fontSize: 11, marginLeft: -3, marginRight: -3 }}>·</span>
      <button
        aria-label="remove a buddy"
        onClick={onRemove}
        style={{
          fontSize:       11,
          fontFamily:     'var(--fonts-body)',
          textTransform:  'lowercase',
          letterSpacing:  '0.02em',
          color:          'var(--colors-gray12)',
          background:     'transparent',
          border:         0,
          cursor:         'pointer',
          padding:        mobile ? '8px 6px' : 0,
          margin:         mobile ? '-8px -6px' : '0 0 0 -8px',
          transition:     'color 150ms ease',
        }}
      >
        -
      </button>
    </div>
    </>
  )
}
