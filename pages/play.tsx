import dynamic from 'next/dynamic'
import { useRouter } from 'next/router'
import SEO from '../components/SEO'
import { useChromeHidden } from '../lib/uiChrome'

// Canvas + Web Audio — client only, no SSR.
const AsciiGame = dynamic(() => import('../components/AsciiGame'), { ssr: false })

// A quiet way back to the playground. It steps aside with the Dock while a run
// is in progress (the game hides global chrome), so it never covers play.
function Return() {
  const hidden = useChromeHidden()
  // The app's router (already in the shared bundle) keeps this a client-side
  // navigation, so retained Home/Work behave as for a Dock link.
  const router = useRouter()
  const go = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault(); router.push('/craft/playground')
  }
  return (
    <nav aria-label="Breadcrumb" hidden={hidden} style={{ position: 'fixed', top: 18, left: 18, zIndex: 2, fontFamily: 'var(--fonts-body)', fontSize: 12, lineHeight: '24px' }}>
      <a href="/craft/playground" className="play-return" onClick={go}>← playground</a>
      <style>{'.play-return{color:var(--colors-gray10);text-decoration:none;border-radius:2px;transition:color 150ms ease;display:inline-block;padding:10px 6px;margin:-10px -6px}.play-return:hover,.play-return:focus-visible{color:var(--colors-gray12)}.play-return:focus-visible{outline:1px solid var(--colors-gray9);outline-offset:3px}'}</style>
    </nav>
  )
}

export default function Play() {
  return (
    <>
      <SEO title="Play" description="Buddy Run — a tiny ASCII arcade. Pick a buddy, jump the hazards, duck the birds, chase the sparkles." />
      <h1 className="vh">Buddy Run — an ASCII arcade game by Ben Sack.</h1>
      <AsciiGame />
      <Return />
    </>
  )
}
