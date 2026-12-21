// Keep required smoke small; focused checks remain runnable with a managed URL.
// Entries are [file, args, timeoutMs?]. Long checks declare their own deadline
// instead of inflating the shared default (see production.mjs).
export const browserSuites = Object.freeze({
  smoke: [
    ['world-home-browser.mjs',[]],
    ['home-startup-regression-browser.mjs',[]],
    ['work-world-browser.mjs',['--production']],
    ['world-home-traversal-browser.mjs',[]],
    ['world-home-retention-browser.mjs',['retained','--assert']],
    ['feature-isolation-browser.mjs',[]],
    // Hard Craft budgets: zero hidden/inactive/offscreen callbacks, lazy init, bounded revisits.
    ['craft-lifecycle-browser.mjs',['ci','--assert'],300000],
    // Craft sketchbook: study links/keyboard, seed URL contract, export, history,
    // responsive layout and the actor's measured hairline contact/suppression.
    ['craft-sketchbook-browser.mjs',[]],
    // Creative studio & playground: Craft discovery, lazy directory, deep links,
    // sandbox persistence/route isolation, motion playback, reduced motion, compact widths.
    ['creative-studio-browser.mjs',[],300000],
    ['creative-refinement-browser.mjs',[],300000],
    // Graphite Garage & Control: trusted keyboard/touch input, lazy admission,
    // fenced vehicle switching, pause/blur/hidden, reduced motion, route isolation.
    ['graphite-exhibits-browser.mjs',[],300000],
    // Between Worlds v0.1 frozen frames: five beats at 1280x800 and 390x844 on a frozen clock.
    ['between-worlds-frames-browser.mjs',[],300000],
  ],
  production: [
    ['world-dock-production-browser.mjs',[]],
    ['world-preview-production-browser.mjs',[]],
    ['craft-lifecycle-browser.mjs',['ci','--assert','--mobile'],300000],
    // Trusted scenery drag / real touch targets, including short landscape.
    ['creative-mobile-browser.mjs',[],180000],
    ['runtime-retention-matrix.mjs',[],600000],
    // Combined Home/Work/Craft route lifecycle with hard inactive-route assertions.
    ['performance-lifecycle-browser.mjs',['ci'],600000],
    // Rendered-frame Work attachment while scrolling; Home viewport containment and route policy.
    ['scroll-policy-browser.mjs',[],600000],
    // Explore on Home: gate-off isolation, or (EXPLORE_REVIEW=1 build) lazy
    // admission, hand-over, exit/Back/Esc disposal, reduced motion, phones.
    ['explore-browser.mjs',[],600000],
    // World play on Home: desktop drag, phone direct touch drag (no hold; no
    // iOS selection/callout/pan from scenery), taps, scroll from empty areas only.
    ['world-play-browser.mjs',[],300000],
    // More Info at all three tour stops, including new tabs and the return
    // to the paused floating card by Back, Escape and the close control.
    ['coast-story-browser.mjs',[],300000],
    // Trusted clicks/taps over the coast: opening skip/home, tour bar after 20+ s
    // of driving, end-of-tour prompt (desktop and phone). Gate-off: nothing to do.
    ['coast-interaction-browser.mjs',[],900000],
  ],
  development: [
    ['world-reliability-browser.mjs',[]],
    ['world-hover-browser.mjs',[]],
    ['world-dock-replay-browser.mjs',[]],
    ['world-customization-browser.mjs',[]],
    ['world-responsive-browser.mjs',[]],
    ['world-behavior-browser.mjs',[]],
    ['world-coastal-birds-browser.mjs',[]],
    ['feature-isolation-browser.mjs',['--development']],
    ['runtime-retention-packs-browser.mjs',[]],
    // Measured 124 s / 179 s on the integration run, too close to the 180 s default.
    ['work-entrance-browser.mjs',[],300000],
    ['work-typography-browser.mjs',[],300000],
    // Explore from each of Ben's activities, both scenes: posture-ordered wind-down.
    ['explore-states-browser.mjs',[],900000],
    ['coast-interaction-browser.mjs',['--lab'],900000],
    // Seamless Explore hand-over: Home's last frame vs the coast's first.
    ['explore-handover-browser.mjs',[],900000],
    // Short welcome (Explore gate): Explore and scene clicks at five moments.
    ['explore-welcome-browser.mjs',[],1800000],
  ],
  // Release-candidate soak: real wall-clock expiry and long mixed-route sessions.
  extended: [
    ['runtime-retention-browser.mjs',[],1200000],
    ['runtime-retention-expiry-browser.mjs',[],1200000],
    ['performance-lifecycle-browser.mjs',['ci','--idle'],1800000],
  ],
})

export function selectedChecks(argv) {
  const suite=argv.find(a=>a.startsWith('--suite='))?.slice(8)||'smoke'
  if(!Object.hasOwn(browserSuites,suite))throw Error(`Unknown browser suite: ${suite}`)
  const only=argv.find(a=>a.startsWith('--only='))?.slice(7).split(',')
  const checks=browserSuites[suite]
  if(only?.some(name=>!checks.some(([file])=>file.replace('.mjs','')===name)))
    throw Error('--only must name checks in the selected suite (without .mjs)')
  return {suite,development:suite==='development',checks:only?checks.filter(([file])=>only.includes(file.replace('.mjs',''))):checks}
}
