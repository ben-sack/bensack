// A Work visit from active Home has a second step. Other routes, older
// baselines and builds with Explore off still go directly to /work.
export const workHistory = '#work-choices[open] a[href="/work"]'

export function dockClick(label) {
  const button = `#footer button[aria-label="${label}"]`
  const click = `document.querySelector('${button}').click()`
  return label === 'Work' ? `${click};document.querySelector('${workHistory}')?.click()` : click
}
