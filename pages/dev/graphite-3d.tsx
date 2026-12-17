import Head from 'next/head'
import Graphite3DLab from '../../components/Graphite3DLab'

// Development-only review of Blender-rendered Graphite packs. Production builds
// return 404; the page is never linked from the site.
export const getStaticProps = async () =>
  process.env.NODE_ENV === 'production' ? { notFound: true } : { props: {} }

export default function Graphite3DDev() {
  return (
    <>
      <Head><title>Graphite 3D · dev</title><meta name="robots" content="noindex" /></Head>
      <Graphite3DLab />
    </>
  )
}
