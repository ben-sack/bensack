import { useEffect, useState, type MutableRefObject } from 'react'
import { styled } from '../stitches.config'
import type { CarSound } from '../lib/useCarSound'

// Development: `?sound` shows what the car's sound is doing (engine, gear, boost, tyres, permission).
const Panel = styled('pre', {
  position: 'absolute', top: 8, left: 8, margin: 0, pointerEvents: 'none', fontFamily: '$mono', fontSize: 11, lineHeight: 1.35,
  color: '#4a463f', background: 'rgba(240,237,230,.82)', borderRadius: 3, padding: '4px 6px', zIndex: 3,
})

export function SoundDebug({ sound }: { sound: MutableRefObject<CarSound | null> }) {
  const [on, setOn] = useState(false)
  const [text, setText] = useState('')
  useEffect(() => { setOn(process.env.NODE_ENV !== 'production' && new URLSearchParams(window.location.search).has('sound')) }, [])
  useEffect(() => {
    if (!on) return
    const id = window.setInterval(() => {
      const i = sound.current?.inspect()
      if (!i) return
      const gear = i.gear < 0 ? 'R' : String(i.gear)
      setText(!i.authorized ? 'sound: click or press a key to start' : `${i.phase} · ${i.rpm} rpm · gear ${gear} · boost ${i.boost} · load ${i.load}\nsqueal ${i.squeal} · pan ${i.mix.pan.toFixed(2)} · dist ${i.mix.distance.toFixed(2)} · lp ${Math.round(i.mix.cutoff)} Hz\n${i.context}${i.allowed ? '' : ' · muted'}${i.enabled ? '' : ' (sound off)'}`)
    }, 200)
    return () => window.clearInterval(id)
  }, [on, sound])
  return on ? <Panel aria-hidden="true">{text}</Panel> : null
}
