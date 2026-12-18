import SEO from '../../../components/SEO'
import BetweenWorldsLab from '../../../components/BetweenWorldsLab'

// Graphite — Between Worlds v0.1, frozen at its approved state (Dec 2026) as a historical
// reference; its artwork is pinned in lib/between-worlds/v01.mjs. The shell is
// server-rendered; the runtime (lib/between-worlds/lab.mjs) and its artwork
// load after mount. Review tools exist only in development.
export default function BetweenWorldsExhibit() {
  return (
    <>
      <SEO title="Between Worlds v0.1" description="Ben drives the drawn Porsche 911 away; at speed it becomes a rendered car and drifts into the street." />
      <BetweenWorldsLab />
    </>
  )
}
