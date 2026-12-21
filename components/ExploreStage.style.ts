import { css } from '../stitches.config'

// The Explore stage's styles, apart from its lazy module: WorldHome renders
// this class when the gate is on, so its rules arrive with Home (server sheet)
// and nothing is inserted at the Explore press. Chrome re-evaluates media
// rules, reloads fonts and repaints the whole page when a new @media block is
// inserted. At the press that showed on Home as a one-frame paper shift.
export const exploreStage = /*#__PURE__*/ css({
  // Above Home's (suspended, transparent) canvas, which follows in the DOM;
  // Home's intro (z-index 1, later in the DOM) still paints over the opening.
  position: 'absolute', inset: 0, zIndex: 1, background: '$gray1', overflow: 'hidden',
  // Home and the opening share a scrollable 400px minimum. Once in the
  // city, frame the car and controls in the actual landscape viewport.
  '@media (max-width: 960px) and (max-height: 400px)': {
    '&[data-city]': { position: 'fixed' },
  },
  '& canvas': { position: 'absolute', inset: 0, width: '100%', height: '100%' },
  '& [data-veil]': { pointerEvents: 'none', transition: 'opacity .6s ease-out' },
  // The keys share Explore's bevel and split its colour seam. Only the
  // faces move, so the 44px hit areas stay fixed through the opening.
  '& [data-controls]': {
    position: 'absolute', zIndex: 2, display: 'flex',
    top: 'max(10px, env(safe-area-inset-top))', right: 'max(16px, env(safe-area-inset-right))',
    '& button': {
      display: 'grid', placeItems: 'center', minWidth: 44, height: 44, px: 3, py: 0,
      fontFamily: '$body', fontSize: 12, fontWeight: 500, letterSpacing: '-.015em', lineHeight: 1,
      border: 0, borderRadius: 0, color: '#fffef9', background: 'none', cursor: 'pointer',
      touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
      '&:focus-visible': {
        outline: 'none',
        '& [data-face]': { outline: '2px solid #2468ec', outlineOffset: 2, boxShadow: '0 0 0 2px white' },
      },
      '&:is(:active, [data-held])': { color: '#ffe4aa' },
    },
    '& [data-face]': {
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, boxSizing: 'border-box',
      height: 27, padding: '0 10px 2px', borderRadius: 8, border: '1px solid #2c2a39',
      pointerEvents: 'none', whiteSpace: 'nowrap',
      '--seam': 'linear-gradient(100deg, #36cabe, #93deff 40%, #8575fa 90%)',
      background: 'linear-gradient(#585866, #30303b) top / 100% calc(100% - 2px) no-repeat, var(--seam)',
      boxShadow: 'inset 0 1px #ffffff52, 0 1px #292638, 0 3px 4px #302b5433',
    },
    '& button:last-child [data-face]': { '--seam': 'linear-gradient(100deg, #a282f7, #ef92d6 40%, #ffa493 75%, #ffda96)' },
    '@media (prefers-reduced-motion: no-preference)': {
      transition: 'opacity 220ms ease-out',
      '& [data-face]': { transition: 'transform 140ms ease-out' },
      '@media (hover: hover) and (pointer: fine)': {
        '& button:hover [data-face]': { transform: 'translateY(-1px)' },
      },
      '& button:is(:active, [data-held]) [data-face]': { transform: 'translateY(2px) scale(.95)', transitionDuration: '65ms' },
    },
  },
  '&[data-explore="loading"] [data-controls]': { opacity: 0 },
  // The way out (city edges candidate): the key leaves with Home's copy returning.
  '& [data-controls][data-returning]': { opacity: 0, pointerEvents: 'none' },
  '& nav, & [data-pad], & button': { zIndex: 2 },
})
