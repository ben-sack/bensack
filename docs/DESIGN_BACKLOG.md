# Design Backlog

Ideas captured from design brainstorm sessions. Roughly prioritized.

## Site theme

- **Temporary light-only presentation** — all routes use the provider's light override, including canvas artwork and native controls. Dark tokens/assets and saved visitor preferences remain intact. The theme toggle stays hidden.
- **Coordinated day/night design pass** — explore daytime scenery in light mode and nighttime scenery in dark mode, with approved night-sky artwork/sprites and page palettes designed together before restoring theme switching. No night artwork is implemented yet.

---

## Interactions

- **Mobile Work traversal (fast follow-up)** — design how Ben moves between job titles on compact Work before implementing. Constraints: rows are 43 px apart; the approved hang frames are too long to climb up; stepping off a title end passes over its last glyph. See `docs/world-preview/WORK-TYPOGRAPHY.md`.
- **Click-to-scatter** — clicking anywhere on the canvas bursts nearby constellation stars outward (repel force at click point)
- **Keyboard shortcuts** — press `1`–`4` to switch animation modes without using the picker buttons
- **Swipe gesture (mobile)** — swipe left/right to cycle through animation modes
- **Picker: hide on hover** — animation picker fades out when the user's cursor is near the bio text, reappears when mouse leaves the text region

---

## Animations

- **"Circuit" mode** — electrons traveling along a PCB-trace grid; nodes light up as signals pass through them. Characters: `+`, `─`, `│`, `╋`, `○`
- **Time-aware scene switching** — constellation mode auto-selects scene based on local time: city at night (20:00–06:00), wave/beach during the day
- **Constellation timer tuning** — increase scene hold time to 30–35 s; add a brief "dissolve" phase where stars drift free before snapping to the next scene
- ~~**Wave scene depth**~~ — removed; surf/Kanagawa wave mode deleted from codebase

---

## Bio Card

- **Grain overlay** — subtle CSS `<canvas>` or SVG noise texture layered over the bio text container for a tactile, printed feel
- **Link hover glyphs** — hovering "databricks" or "disney" reveals a tiny ASCII logo/glyph inline (e.g. `[◆]` for Databricks)
- **Tagline shuffle on load** — the bio paragraph body-text does the same letter-shuffle reveal as the time/location header

---

## Misc / Polish

- **Favicon animation** — cycle the favicon between a few ASCII frames (subtle; only when tab is visible)
- **Reduced-motion fallback** — when `prefers-reduced-motion` is set, replace all canvas animations with a single static art scene rendered once
- **Correct SEO canonical + OG metadata** — use the resolved pathname instead of `router.route` for dynamic pages like `/craft/[slug]`, and add a real default OG image so sharing previews don’t quietly break

---

## Performance

- ~~**Dynamically import `SignalField`**~~ — done; `next/dynamic` with `ssr: false` in `index.tsx` and `_app.tsx`
- ~~**Reduce global `SignalField` cost on content pages**~~ — archived at `/archive/density`; active content pages no longer import or mount it. See `docs/world-preview/OPTIMIZATION.md`.
- **Pause archived field on hidden tab** — deferred unless the ASCII experiment is reactivated; it is no longer part of normal content-page processing.
- **ipinfo.io token** — deferred to prod; move to `NEXT_PUBLIC_IPINFO_TOKEN` env var

---

## Code Structure

- ~~**Extract `shuffleLetters`**~~ — done; moved to `lib/utils.ts`, removed from `index.tsx` and `work.tsx`
- **Finish `shuffleLetters` cleanup** — `photos.tsx` still has a local copy instead of importing the shared util
- **Extract link hover CSS** — `work.tsx` repeats `onMouseEnter/onMouseLeave` color swap 8+ times; replace with a Stitches class `'&:hover': { color: '$gray12' }`
- **Validate craft seed params** — `/craft/[slug]` still trusts arbitrary `?seed=` values; guard invalid hex strings before syncing the URL so shared links stay stable
- **Move legacy craft inventory out of `lib/data.ts`** — keep active craft items in the runtime data file and archive older experiments elsewhere so the current grid stays easy to maintain
- **Remove leftover dead refs / branches** — clear small leftovers like unused refs and stale commented runtime code that accumulate during design iteration
- ~~**Resolve `PerspectiveGrid.tsx`**~~ — done; moved to `perspectivegrid` feature branch, removed from main

---

## Content

- ~~**Render skills, education, and job descriptions on `/work`**~~ — done; all `data.ts` fields now render
- ~~**Rename `/resume` to `/work`**~~ — done; page, route, dock label, and SEO updated
- **Rewrite home bio** — "engineer focused on building reliable systems..." doesn't match the creative energy of the site; write copy that sounds like someone who built ASCII buddy creatures
- **Connect real craft video assets** — 26 items in `data.ts` all point to `assetUrl('peach.mp4')`; connect real recordings or pull craft from primary nav until they exist
- **Photos page** — linked from dock with equal weight as Work/Craft but renders "coming soon"; deprioritize visually in dock or fill with real content

---

## Design

- **Add a single accent color** — pure grayscale palette is clean but lacks a visual anchor; one warm accent used on the name, active dock dot, or hover states would make the site more memorable without breaking minimalism
- **Make scene controls discoverable** — "rain" and "stars" buttons at `11px` / `color: gray8` control the most delightful part of the experience; increase contrast or add a visual hint on arrival
- **Ground text overlay to ASCII field** — home page bio floats at `top: 9vh` with no visual relationship to the background; a subtle frosted-glass backdrop or spatial anchoring would unify them
- ~~**ASCII backdrop on non-home pages**~~ — done; density field at 13% opacity rendered globally from `_app.tsx`, excluded on home

---

## DevX

- **Add a real quality gate** — add `lint`, `typecheck`, and optional dead-code checks so cleanup regressions are caught before they accumulate
- **Tighten TS / lint guardrails without slowing iteration** — evaluate `noUnusedLocals`, `noUnusedParameters`, or lint-based equivalents so unused refs, helpers, and branches surface earlier
- **Stabilize shared client helpers** — clean up small inefficiencies in hooks like `useSoundEnabled` so shared interactive state stays predictable as more animated surfaces are added
