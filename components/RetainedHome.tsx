import WorldHome from './WorldHome'
import RetainedEnvironment from './RetainedEnvironment'

// Bounded retention: a Home left inactive this long is disposed. A later visit
// rebuilds from the browser's HTTP cache without replaying the reveal/welcome.
export { HOME_RETENTION_MS } from '../lib/route-retention.mjs'

// One lazily created Home stays mounted across ordinary client-side routes.
// While another route is active it is display:none and inert: not focusable,
// absent from the accessibility tree, without pointer input, metadata, audio,
// clock updates or a running simulation (WorldHome suspends its runtime).
export default function RetainedHome({ active }: { active: boolean }) {
  // display:contents keeps the visible Home's layout identical to an unwrapped page.
  return <RetainedEnvironment active={active} name="home">
    <WorldHome active={active} />
  </RetainedEnvironment>
}
