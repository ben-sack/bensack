// Between Worlds v0.1: the playground exhibit (/craft/playground/between-worlds) as approved and
// promoted on 2026-12-16, kept as a historical reference. It names its artwork explicitly instead of
// following the lab's default vehicle, so later work on the shared runtime (the journey, Explore,
// new car packs) cannot change which files it loads. The bytes of every file under these paths are
// pinned in scripts/between-worlds-v01.test.mjs; its frames in scripts/between-worlds-frames-browser.mjs.
export const BETWEEN_WORLDS_V01 = Object.freeze({
  // The approved departure v0.6 (2D drawing sequence).
  departure: '/graphite-between-worlds/departure-v0.6/',
  // The approved 993 Turbo pack (10° camera elevation, blank plate): the car after the change.
  pack: '/graphite-3d/993-turbo/',
  // Its approved eye-level companion (0°), used for the change itself.
  lower: Object.freeze(['/graphite-3d/993-turbo-el0/']),
})
