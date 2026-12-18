import Head from 'next/head'
import GraphiteJourney from '../../../components/GraphiteJourney'

// The Graphite journey: Between Worlds through Graphite City to Anime City. Development only: production
// builds return 404 and nothing on the site links here. The lab, three.js and the City load after mount.
export const getStaticProps = async () =>
  process.env.NODE_ENV === 'production' ? { notFound: true } : { props: {} }

export default function GraphiteJourneyDev() {
  return (
    <>
      <Head><title>Graphite journey · dev</title><meta name="robots" content="noindex" /></Head>
      <GraphiteJourney />
    </>
  )
}
