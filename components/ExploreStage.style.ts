import { css } from '../stitches.config'

// The Explore stage's styles, apart from its lazy module: WorldHome renders
// this class when the gate is on, so its rules arrive with Home (server sheet)
// and nothing is inserted at the Explore press. Chrome re-evaluates media
// rules, reloads fonts and repaints the whole page when a new @media block is
// inserted ('@touch' below); at the press that showed on Home as a one-frame
// shift of the page's paper.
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
  '& [data-controls]': {
    // Top right: the Dock owns the bottom edge on Home, the intro the top centre.
    position: 'absolute', right: 'max(12px, env(safe-area-inset-right))', top: 'max(12px, env(safe-area-inset-top))', zIndex: 2, background: '$gray1', color: '$gray11',
    px: 12, py: 6, borderRadius: 4, fontFamily: '$body', fontSize: 13,
    '& button': { font: 'inherit', border: 0, color: 'inherit', background: 'none', padding: 5, cursor: 'pointer', '@touch': { minHeight: 42 } },
  },
  '& nav, & [data-pad], & button': { zIndex: 2 },
})
