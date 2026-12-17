import Head from 'next/head'
import GraphiteCity from '../../../components/GraphiteCity'

// Graphite City: a real-time free-roam drive. Development only: production builds return
// 404 and nothing on the site links here. three.js and the car load only after this page mounts.
export const getStaticProps = async () =>
  process.env.NODE_ENV === 'production' ? { notFound: true } : { props: {} }

export default function GraphiteCityDev() {
  return (
    <>
      <Head><title>Graphite City · dev</title><meta name="robots" content="noindex" /></Head>
      <GraphiteCity />
    </>
  )
}
