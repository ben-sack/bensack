import dynamic from 'next/dynamic'
import SEO from '../../components/SEO'

const SignalField = dynamic(() => import('../../components/SignalField'), { ssr: false })

// Preserve the former content-page background, including its original settings,
// as an explicitly visited archive rather than a second active world loop.
export default function DensityArchive() {
  return <>
    <SEO title="ASCII density background archive" description="The archived ASCII density background." noIndex />
    <div style={{ opacity: 0.13, pointerEvents: 'none' }}>
      <SignalField mode="density" maxFps={24} fullControls={false} />
    </div>
  </>
}
