// Keep required smoke small; focused checks remain runnable with a managed URL.
export const browserSuites = Object.freeze({
  smoke: [
    ['world-home-browser.mjs',[]],
    ['work-world-browser.mjs',['--production']],
    ['world-home-traversal-browser.mjs',[]],
    ['world-home-retention-browser.mjs',['retained','--assert']],
    ['feature-isolation-browser.mjs',[]],
  ],
  production: [
    ['world-dock-production-browser.mjs',[]],
    ['world-preview-production-browser.mjs',[]],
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
