import SEO from '../../../components/SEO'
import MotionStudio from '../../../components/MotionStudio'

// The shell is server-rendered; the playback runtime and sprite packs load
// after mount, and only the packs the selected action needs.
export default function MotionExhibit() {
  return (
    <>
      <SEO title="Motion studio" description="Ben and Andy’s movement vocabulary from sack.sh, one approved animation at a time." />
      <MotionStudio />
    </>
  )
}
