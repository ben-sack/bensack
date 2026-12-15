// Public motion studio catalog: plain data, importable by the page shell
// without loading the playback runtime or any vendor module. Each entry was
// verified against its real implementation in motion-studio.mjs. Contextual
// takes below provide their own approved support / placed actors. Tall mantle,
// leaning and fetch remain excluded rather than approximating their contacts.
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

// Public, narrowly composed studies. No preview recipes or inspector APIs.
export const MOTION_STUDIES = Object.freeze([
  { id: 'petting-andy', category: 'interactions', label: 'Ben & Andy', pack: 'dog', note: 'An approach, the native petting contact, and a quiet return to standing.' },
  { id: 'low-rock', category: 'interactions', label: 'across a low rock', pack: 'terrain', note: 'A certified 10-unit rock: native stepping up, supported walking across, then stepping down. No jump or interpolated frames.' },
  { id: 'afternoon-sketching', category: 'sequences', label: 'an afternoon sketching', pack: 'reading', fixture: 'ledge', activity: 'sketch', note: 'Walk along the support, sit, sketch, put the book away, stand, and leave the seat.' },
  { id: 'quiet-reading', category: 'sequences', label: 'a moment reading', pack: 'reading', fixture: 'ledge', activity: 'read', note: 'An unhurried reading study, with the complete seated entry and put-away before standing.' },
])
export const motionStudy = id => MOTION_STUDIES.find(s => s.id === id) ?? null
export const MOTION_GROUPS = Object.freeze({
  ben: { movement: ['idle', 'walk', 'run', 'jump'], gestures: ['wave', 'greet', 'think', 'stretch'], activities: ['sit', 'sleep', 'read', 'sketch'] },
  andy: { movement: ['idle', 'wag', 'walk', 'trot'], activities: ['sit', 'sleep', 'bow', 'stretch'] },
})

