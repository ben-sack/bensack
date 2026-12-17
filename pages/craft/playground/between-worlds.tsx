import Head from 'next/head'
import BetweenWorldsLab from '../../../components/BetweenWorldsLab'

// Graphite — Between Worlds transition lab (Phase 1). Development only:
// production builds return 404 and nothing on the site links here. The lab's
// runtime and assets load only after this page mounts.
export const getStaticProps = async () =>
  process.env.NODE_ENV === 'production' ? { notFound: true } : { props: {} }

export default function BetweenWorldsDev() {
  return (
    <>
      <Head><title>Between Worlds · dev</title><meta name="robots" content="noindex" /></Head>
      <BetweenWorldsLab />
    </>
  )
}
