import { useCallback, useEffect, useState } from 'react'
import type { AppProps } from 'next/app'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { ThemeProvider } from 'next-themes'
import { CSS } from '@stitches/react'
import dynamic from 'next/dynamic'
import { globalStyles, darkTheme, config } from '../stitches.config'
import Box from '../components/Box'
import Dock from '../components/Dock'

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
  const [homeRetained, setHomeRetained] = useState(showHome)
  useEffect(() => { if (showHome) setHomeRetained(true) }, [showHome])
  const evictHome = useCallback(() => setHomeRetained(false), [])

  const mainCss: CSS<typeof config> = {
    display: 'flex',
    fd: 'column',
    position: 'relative',
    minHeight: '100vh',
    px: '$3',
    py: '120px',
    margin: '0 auto',
    '@mobile': { pt: '40px' },
    ...(['/', '/dev', '/archive/ascii'].includes(route) ? { padding: 0, maxWidth: 'none', minHeight: '100dvh', overflow: 'hidden', '@mobile': { padding: 0 } } : {}),
    ...(route === '/play' ? { padding: 0, maxWidth: 'none', minHeight: '100dvh', overflow: 'hidden' } : {}),
    ...(route === '/work'   ? { maxWidth: 720 } : {}),
    ...(route === '/genart' ? { maxWidth: 900, py: '40px' } : {}),
    ...(route === '/craft' ? { maxWidth: 720, padding: '8px 0px 4px 4px' } : {}),
    ...(route === '/craft/[slug]' ? { padding: 0, maxWidth: 'none', minHeight: '100dvh' } : {}),
    ...(route === '/photos' ? { padding: 8, maxWidth: 'none' } : {}),
  }

  return (
    <>
      <Head>
        <title>Ben Sack</title>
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
        <Box as="main" css={mainCss}>
          {(homeRetained || showHome) && <RetainedHome active={showHome} onEvict={evictHome} />}
          {!showHome && <Component {...pageProps} key={router.route} />}
        </Box>
        {/* Global grayscale→color wash. Sits above everything and blends its hue
            onto the whole site; pointer-events:none so it never blocks input. */}
        <ColorWash />
      </ThemeProvider>
    </>
  )
}
