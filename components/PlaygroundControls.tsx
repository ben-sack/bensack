import { isValidElement, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { styled } from '../stitches.config'

// Quiet text controls shared by the playground's interactive exhibits (motion
// studio, garage, control): one labelled row of plain buttons with dot
// separators, and press-and-hold controls for touch screens.

export const Row = styled('div', {
  display: 'flex', ai: 'baseline', flexWrap: 'wrap', gap: '4px 10px', fontFamily: '$body', fontSize: 13, lineHeight: '24px', color: '$gray8',
  '[data-label]': { width: 52, flexShrink: 0, color: '$gray9', fontSize: 12 },
  // A separator travels with the item after it: wrapped rows never end on a dot.
  '[data-item]': { display: 'inline-flex', ai: 'baseline', gap: 10, whiteSpace: 'nowrap' },
  '& button': {
    font: 'inherit', color: '$gray10', background: 'none', border: 0, padding: 0, cursor: 'pointer', borderRadius: 2, transition: 'color 150ms ease',
    '&:hover, &:focus-visible': { color: '$gray12' },
    '&[aria-pressed="true"]': { color: '$gray12', textDecoration: 'underline', textDecorationColor: '$colors$gray6', textUnderlineOffset: 4 },
    '&:focus-visible': { outline: '1px solid $gray9', outlineOffset: 3 },
    '&:disabled': { opacity: 0.4, cursor: 'default' },
    // Real, non-overlapping targets; negative margins made adjacent control
    // rows' padded hit areas overlap on touch screens.
    '@mobile': { py: 10, minWidth: 44 },
    '@touch': { py: 10, minWidth: 44 },
  },
})

export const Note = styled('p', { fontFamily: '$body', fontSize: 13, lineHeight: '20px', color: '$gray10', mt: '$3', minHeight: 40, maxWidth: 460 })

export function Choices<T extends string | number>({ label, items, value, onChange, format, disabled = false }: { label: string; items: readonly T[]; value: T; onChange: (v: T) => void; format?: (v: T) => string; disabled?: boolean }) {
  return (
    <Row role="group" aria-label={label}>
      <span data-label="" aria-hidden="true">{label}</span>
      {items.map((item, i) => (
        <span key={String(item)} data-item="">
          {i > 0 && <span aria-hidden="true">·</span>}
          <button type="button" aria-pressed={item === value} disabled={disabled} onClick={() => onChange(item)}>{format ? format(item) : String(item)}</button>
        </span>
      ))}
    </Row>
  )
}

/** One labelled row of separated items (buttons or text). */
export function Items({ label, children }: { label: string; children: ReactNode[] }) {
  const items = children.filter(Boolean)
  return (
    <Row role="group" aria-label={label}>
      <span data-label="" aria-hidden="true">{label}</span>
      {items.map((child, i) => <span key={isValidElement(child) && child.key !== null ? child.key : i} data-item="">{i > 0 && <span aria-hidden="true">·</span>}{child}</span>)}
    </Row>
  )
}

// Press-and-hold controls for touch: shown only where hovering is unavailable,
// sized for thumbs, and kept below the stage so they never cover the artwork.
// Only the controls themselves suppress native panning; the page still scrolls.
export const HoldPad = styled('div', {
  display: 'none',
  '@touch': { display: 'flex' },
  jc: 'space-between', flexWrap: 'wrap', gap: 10, mt: 18, userSelect: 'none', WebkitUserSelect: 'none',
  '[data-group]': { display: 'flex', gap: 8 },
  '& button': {
    minWidth: 48, height: 48, px: 12, borderRadius: 24, border: '1px solid $gray5', background: '$gray1', color: '$gray11',
    fontFamily: '$body', fontSize: 13, touchAction: 'none', WebkitTouchCallout: 'none', cursor: 'pointer',
    '&:active': { background: '$gray3', color: '$gray12' },
    '&:disabled': { opacity: 0.4 },
  },
})

type Hold = { press: (intent: string, pointer: string) => void; release: (intent: string, pointer: string, cancelled?: boolean) => void }
/** Pointer handlers holding `intent` for exactly as long as a pointer stays down on the control. */
export function holdHandlers(intent: string, target: () => Hold | null) {
  const id = (e: ReactPointerEvent) => intent + ':' + e.pointerId
  const end = (e: ReactPointerEvent<HTMLButtonElement>) => { target()?.release(intent, id(e)) }
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.preventDefault()
      e.currentTarget.setPointerCapture?.(e.pointerId)
      target()?.press(intent, id(e))
    },
    onPointerUp: end,
    onPointerCancel: (e: ReactPointerEvent<HTMLButtonElement>) => target()?.release(intent, id(e), true),
    onLostPointerCapture: (e: ReactPointerEvent<HTMLButtonElement>) => target()?.release(intent, id(e), true),
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  }
}
