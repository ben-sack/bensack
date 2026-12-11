# Coastal world homepage and ASCII archive

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

The approved living world now serves `/`. `components/WorldHome.tsx` is shared by
`pages/index.tsx` and the retained `/world-preview` development route, so physics,
artwork, gestures, fetch, bows, editor and entrance are not copied or rebuilt.

## Routes

| Route | Behavior |
| --- | --- |
| `/` | Coastal world homepage; normal customization, no pause button or behavior review tools |
| `/world-preview` | Same world, with development playback controls |
| `/world-preview?behaviors=1` | Optional animation review tools |
| `/archive/ascii` | Original ASCII homepage/playground, unlisted and marked `noindex,follow` |
| `/play` | Existing hidden ASCII arcade, still reachable from the archive |
| `/work`, `/craft`, other existing pages | Existing content and behaviors retained |

The preview also uses `noindex,follow` and points its canonical URL to `/`.
The homepage canonical URL excludes development query strings. No new links to
the archive or review UI are added to the homepage or Dock.

## Load reveal

Each mount draws the landscape from blank paper using the existing scene-change
compositor’s incoming graphite passes and 2.2-second timing. It runs alongside
Ben’s existing typography entrance in the same scheduler; the text entrance still
runs only once per tab session. Foreground props regain native sharpness early.
No new artwork, animation loop or React frame updates are added. Reduced motion
shows the full scene immediately. Editing, explicit world input, scene changes,
pausing in the preview or resizing settle the reveal to the native scene. Hidden
or offscreen time stays suspended, and temporary surfaces are released on finish
or teardown.

## Default and saved worlds

`DEFAULT_SCENE` is coastal in both the runtime and initial UI. Missing/invalid
scene preferences resolve to coastal. An explicit saved alpine choice still
restores, and retired meadow saves retain the established migration to alpine.
Existing saved layouts, the original v1 scene key, entrance session guard and
ASCII `sf:*` preferences are preserved. Old ASCII preferences cannot choose the
new homepage's scene. Customizing or switching scenes does not discard layouts.

Home and preview force a light sketchbook theme: Ben, Andy, scenery and paper
stay light, with dark text and a light Dock for contrast. The route-level theme
override does not change the stored theme preference; other pages restore the
visitor's chosen or system theme. The runtime follows the effective forced
theme, including weather and editor overlays. Reduced motion still starts a
static world; the public homepage has no playback control. Development playback
controls remain on the separate preview route.

## Integration

- Original `pages/index.tsx` moved to `pages/archive/ascii.tsx` with only import,
  component-name and archive metadata changes. Its renderer, controls, scene
  registry, optional visitor lookup and saved preferences remain intact.
- Original `pages/world-preview.tsx` moved into `components/WorldHome.tsx`; home
  and preview use that shared implementation. Review controls are preview-only.
- `_app.tsx` gives home, preview and archive full-viewport layouts, including
  mobile padding. It excludes the background ASCII density layer from those
  routes. Existing Work/other-page background behavior stays in place.
- `SEO.tsx` adds optional canonical-path and no-index overrides; other pages keep
  their existing defaults.
- Existing browser harnesses now check the ASCII archive where they previously
  expected the old homepage. A dedicated Home harness checks promotion itself.

## Validation

- 69 Node tests pass, including the shared coastal default, missing/invalid
  preferences and preservation of saved alpine/retired meadow data, as well as
  existing asset/source hashes, physics, entrances, companion and behavior tests.
- TypeScript and the optimized production build pass. Home, preview and editor
  acceptance checks pass against that build with zero page errors or failed
  requests; the archive and existing content routes remain functional.
- `world-home-browser.mjs` checks the real Home route: coastal default despite
  old ASCII preferences, progressive sketch coverage alongside the typography
  entrance, single canvas, absence of ASCII
  code loading, no public pause/review tools, SEO, customization, Dock route
  return/disposal, persistence, preview tools, archive, arcade/Craft and mobile.
- Existing entrance/weather/lifecycle, responsive/Dock, scene picker and editor
  browser checks are retained.

Work remains on `codex/world-preview`. This is a local integration; no deployment,
push, merge or change to the separate story branch is included.
