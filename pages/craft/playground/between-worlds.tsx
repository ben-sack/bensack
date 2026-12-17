import SEO from '../../../components/SEO'
import BetweenWorldsLab from '../../../components/BetweenWorldsLab'

// Graphite — Between Worlds, locked at its approved state. The shell is
// server-rendered; the runtime (lib/between-worlds/lab.mjs) and its artwork
// load after mount. Review tools exist only in development.
export default function BetweenWorldsExhibit() {
  return (
    <>
      <SEO title="Between Worlds" description="Ben drives the drawn Porsche 911 away; at speed it becomes a rendered car and drifts into the street." />
      <BetweenWorldsLab />
    </>
  )
}
