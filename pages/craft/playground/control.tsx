import SEO from '../../../components/SEO'
import GraphiteControl from '../../../components/GraphiteControl'

// The shell is server-rendered; the control runtime and Ben's packs load after
// mount, and each place admits only the artwork it uses.
export default function ControlExhibit() {
  return (
    <>
      <SEO title="Graphite Control" description="Walk, run, jump and climb with Ben through the Graphite physics and traversal behind sack.sh." />
      <GraphiteControl />
    </>
  )
}
