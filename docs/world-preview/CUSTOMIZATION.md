# Inline world customization

On `codex/world-preview`, **customize world** now sits directly beneath the home
copy, using the live homepage playground's small text rows and arrow marker.
The floating bottom-right card is gone. The main rows select meadow/alpine/coastal
or add a cloud, driftwood or dune grass. A quiet pause/resume action remains.

The optional **edit scenery** disclosure holds existing prop positioning, size,
mirroring, seating and removal. Clouds join the same selector: edit position,
height, size and local clear/rain/snow weather, or remove them. Cloud dragging is
unchanged and persists its normalized placement. Clouds use the approved ambient
model and artwork; new clouds respect its existing 16-cloud limit.

Andy has no removal control and remains enabled, including when loading an older
save that had disabled him. The v1 scene format and all saved scene layouts remain
valid. Wind and weather data/engine APIs remain intact; the main menu no longer
exposes wind or global weather settings.

The expanded controls have no border or card chrome. A feathered paper backing
keeps scenery from interfering with the text on small screens. The editor scrolls
within the viewport; collapsed controls are removed from the tab order. Native
buttons expose scene state and expansion, with larger mobile targets and no
entrance animation under reduced motion. No homepage typography, production `/`,
assets, physics, navigation, theme or story branch code was changed.

Validation: 36 existing Node tests, TypeScript and the production build pass.
The optimized customization and scene-transition browser checks pass with no
browser errors or HTTP failures. The existing entrance,
weather, cloud dragging, navigation/lifecycle and coastal seating/editor browser
regressions pass. `scripts/world-customization-browser.mjs` checks real pointer
hit targets, keyboard expansion, light/dark, 320/390/667/1440px layouts, cloud and
prop creation/edit/removal, cloud reload/weather/drag persistence, old companion
preferences, scene isolation and reduced motion. Screenshots and its JSON report
are local under `.screenshots/world-preview/`.

## Character name tags

Hover the visible Ben or Andy sprite for a small matching name tag. Tight bounds
for every approved pose were derived from the unchanged light/dark atlas alpha
and stored in `lib/world/actor-bounds.mjs`; the browser does no pixel reads.
`actor-hover.mjs` applies the renderer's facing, anchor, scale and pose offset.
The existing draw loop positions one pointer-transparent DOM tooltip, with no
React frame updates or second animation loop. It hides on exit, touch, drag,
offscreen suspension and cleanup, and when a moving character leaves the pointer.

The hover browser check passes for both names/themes, Ben's typography perch and
ground pose, pointer exit, moving away, touch and mobile bounds. The optimized
build and 36 existing Node checks pass. Review images are `hover-*.png` in the
local screenshots directory.
