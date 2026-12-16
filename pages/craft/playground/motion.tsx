import SEO from '../../../components/SEO'
import MotionStudio from '../../../components/MotionStudio'

// The shell is server-rendered; the playback runtime and sprite packs load
// after mount, and only the packs the selected action needs.
export default function MotionExhibit() {
  return (
    <>
      <SEO title="Motion studio" description="An animation sketchbook of Ben and Andy’s movements, shared moments and quiet rituals." />
      <MotionStudio />
    </>
  )
}
