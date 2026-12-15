import SEO from '../../../components/SEO'
import WorldSandbox from '../../../components/WorldSandbox'

// The shell (panel and controls) is server-rendered for a stable first paint,
// as Home's is; the runtime module loads only after mount on this route.
export default function WorldExhibit() {
  return (
    <>
      <SEO title="Graphite world" description="Rearrange a small Graphite coast or alpine meadow and watch Ben and Andy live in it." />
      <WorldSandbox />
    </>
  )
}
