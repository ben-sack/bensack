// Public motion studio catalog: plain data, importable by the page shell
// without loading the playback runtime or any vendor module. Each entry was
// verified against its real implementation in motion-studio.mjs. Contextual
// actions are offered only with their physical context (read/sketch on a
// ledge); supported climbing is not offered (it needs certified obstacle
// geometry), nor are leaning, petting or fetch (they need two placed actors).
/** Actions offered publicly, verified against their real implementations. */
export const MOTION_ACTIONS = Object.freeze({
  ben: Object.freeze([
    { id: 'idle', label: 'idle', note: 'Standing, breathing, the occasional blink.' },
    { id: 'walk', label: 'walk', note: 'The walk cycle advances with distance, not time, so feet never slide.' },
    { id: 'run', label: 'run', note: 'The same physics at running speed, with its own stride.' },
    { id: 'jump', label: 'jump', note: 'A standing jump: crouch, rise, fall and a landing recovery.' },
    { id: 'wave', label: 'wave', pack: 'expression', note: 'A short wave from the side pose.' },
    { id: 'greet', label: 'greet', pack: 'expression', note: 'He turns toward you, waves, and turns back to the world.' },
    { id: 'think', label: 'think', pack: 'expression', note: 'A pause to think something over.' },
    { id: 'stretch', label: 'stretch', pack: 'expression', note: 'A full standing stretch and recovery.' },
    { id: 'sit', label: 'sit', note: 'Sits down on the ground and stays.' },
    { id: 'sleep', label: 'sleep', note: 'Sits, lies down and drifts off.' },
    { id: 'read', label: 'read', pack: 'reading', fixture: 'ledge', note: 'Seated on a ledge: long holds, page turns and rare glances up.' },
    { id: 'sketch', label: 'sketch', pack: 'reading', fixture: 'ledge', note: 'Seated on a ledge: small strokes, pauses and the odd look outward.' },
  ]),
  andy: Object.freeze([
    { id: 'idle', label: 'idle', note: 'Standing, attentive.' },
    { id: 'wag', label: 'wag', note: 'A happy tail.' },
    { id: 'walk', label: 'walk', note: 'Her walk, driven by distance like Ben’s.' },
    { id: 'trot', label: 'run', note: 'Her trot, the gait she uses to catch up.' },
    { id: 'sit', label: 'sit', note: 'Sits down and stays.' },
    { id: 'sleep', label: 'sleep', note: 'Lies down and falls asleep.' },
    { id: 'bow', label: 'play bow', pack: 'bow', note: 'Front down, tail up: an invitation to play.' },
    { id: 'stretch', label: 'stretch', pack: 'bow', note: 'A long, slow stretch.' },
  ]),
})

export const MOTION_RATES = Object.freeze([1, .5, .25])
export const motionAction = (character, id) => MOTION_ACTIONS[character]?.find(a => a.id === id) ?? null

