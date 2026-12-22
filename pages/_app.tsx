import { useEffect, useRef } from 'react'
import type { AppProps } from 'next/app'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { ThemeProvider } from 'next-themes'
import { CSS } from '@stitches/react'
import dynamic from 'next/dynamic'
import { globalStyles, darkTheme, config } from '../stitches.config'
import Box from '../components/Box'
import Dock from '../components/Dock'
import RetainedEnvironment from '../components/RetainedEnvironment'
import { useRouteRetention } from '../lib/useRouteRetention'
import { HOME_RETENTION_MS, WORK_RETENTION_MS, isolatesEnvironments } from '../lib/route-retention.mjs'
import { WorkActive } from '../lib/work-lifecycle'

const ColorWash   = dynamic(() => import('../components/ColorWash'),   { ssr: false })
// Server-rendered on `/`; other routes load Home's code only when it is first visited.
const RetainedHome = dynamic(() => import('../components/RetainedHome'))

globalStyles()

const HOME_ROUTE = '/'

export default function App({ Component, pageProps }: AppProps) {
  const router = useRouter()
  const route = router.pathname
  // Home is created lazily on its first visit, then retained (suspended) while
  // other routes are active, until bounded eviction releases it.
  const showHome = route === HOME_ROUTE
  // Review/archive worlds and playground engines must not coexist with hidden
  // production environments (see ISOLATED_ROUTES).
  const retainInactive = !isolatesEnvironments(route)
  // The same isolation releases suspended Craft artwork (Craft itself is never a
  // hidden retained page; only its bounded artwork pool outlives the gallery).
  useEffect(() => {
    if (!retainInactive) void import('../lib/genart/retention.mjs').then(m => m.releaseCraftRetention())
  }, [retainInactive])
  const home = useRouteRetention(showHome, HOME_RETENTION_MS, retainInactive)
  const homeRetained = home.resident
  const showWork = route === '/work'
  const work = useRouteRetention(showWork, WORK_RETENTION_MS, retainInactive)
  // Capture only Work's latest Next page and props, not another route's props.
  const workPage = useRef<{ Component: typeof Component; pageProps: typeof pageProps } | null>(null)
  if (showWork) workPage.current = { Component, pageProps }
  if (!work.resident) workPage.current = null
  const WorkPage = workPage.current?.Component

  const mainCss: CSS<typeof config> = {
    display: 'flex',
    fd: 'column',
    position: 'relative',
    minHeight: '100vh',
    px: '$3',
    py: '120px',
    margin: '0 auto',
    '@mobile': { pt: '40px' },
    ...(['/', '/dev', '/archive/ascii', '/craft/playground/world', '/craft/playground/ascii'].includes(route) ? { padding: 0, maxWidth: 'none', minHeight: '100dvh', overflow: 'hidden', '@mobile': { padding: 0 } } : {}),
    ...(route === '/play' ? { padding: 0, maxWidth: 'none', minHeight: '100dvh', overflow: 'hidden' } : {}),
    ...(route === '/work'   ? { maxWidth: 720 } : {}),
    ...(route === '/genart' ? { maxWidth: 900, py: '40px' } : {}),
    // Craft shares Work's reading column and vertical rhythm.
    ...(['/craft', '/craft/studies'].includes(route) ? { maxWidth: 720 } : {}),
    // The playground directory and its document-style exhibits keep the column.
    ...(['/craft/playground', '/craft/playground/motion', '/craft/playground/generative'].includes(route) ? { maxWidth: 720 } : {}),
    ...(route === '/craft/[slug]' ? { padding: 0, maxWidth: 'none', minHeight: '100dvh' } : {}),
    ...(route === '/photos' ? { padding: 8, maxWidth: 'none' } : {}),
  }

  return (
    <>
      <Head>
        <title>Ben Sack</title>
        {/* viewport-fit=cover: in landscape on notched phones the page paints edge to
            edge instead of being letterboxed with body-coloured bars; interactive UI
            keeps clear of the notch through env(safe-area-inset-*). */}
        <meta key="viewport" name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2" />
        <link rel="icon" type="image/png" href="/favicon.png?v=2" />
        <link rel="shortcut icon" href="/favicon.png?v=2" />
        <link rel="preload" href="/X-Regular.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/X-Medium.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </Head>

      {/* Temporary light-only presentation pending a coordinated day/night design pass.
          Keep dark tokens, artwork and saved preferences available for its return. */}
      <ThemeProvider disableTransitionOnChange attribute="class" value={{ dark: darkTheme.className }} forcedTheme="light">
        {/* The ASCII field remains available at /archive/density and /archive/ascii. Content routes
            no longer mount its independent background animation loop. */}
        <Dock />
        {/* Root scroll policy derives from the active route only (never from a mounted,
            retained Home): `contained` makes Home a viewport environment (see globalStyles). */}
        <Box as="main" css={mainCss} data-scroll-policy={showHome ? 'contained' : 'document'}>
          {(homeRetained || showHome) && <RetainedHome active={showHome} key={`home:${home.generation}`} />}
          {work.resident && WorkPage && <RetainedEnvironment active={showWork} name="work" key={`work:${work.generation}`}>
            <WorkActive.Provider value={showWork}><WorkPage {...workPage.current!.pageProps} /></WorkActive.Provider>
          </RetainedEnvironment>}
          {!showHome && !showWork && <Component {...pageProps} key={router.route} />}
        </Box>
        {/* Global grayscale→color wash. Sits above everything and blends its hue
            onto the whole site; pointer-events:none so it never blocks input. */}
        <ColorWash />
      </ThemeProvider>
    </>
  )
}
