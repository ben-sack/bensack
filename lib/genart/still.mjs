// Development budgets, not changed normal-motion algorithms. One native frame
// per shared scheduler turn; deterministic virtual 60 Hz, never a synchronous
// multi-second warmup. The developing canvas is withheld until the final frame.
export const STILL_FRAMES = Object.freeze({
  'flow-field': 120, 'charge-field': 120, 'curl-flow': 180,
  'strange-attractor': 90, 'reaction-diffusion': 180, truchet: 1,
})
