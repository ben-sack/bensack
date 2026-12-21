# Design constraints

sack.sh should feel deliberate, quiet and personal. Preserve the minimal UI,
typography, spacing, existing content, subtle transitions and generative art.
Material visual and movement changes require human review; permission to
implement a candidate is not approval to promote it.

## World and characters

- Approved Ben/Andy identity, proportions, shading, pixel registration and scale
  are constraints. Render existing frames directly; do not stretch, splice,
  recolor, regenerate or adjust contact geometry to make an assertion pass.
- Behaviors should feel organic: remaining still, long reading/rest sessions,
  occasional gestures, irregular page turns and rare glances. Avoid quotas or
  mandatory cycles that demonstrate every available clip.
- Preserve coherent posture: finish sitting before reading; put the book away
  while seated, stand completely, then walk/descent. Share compatible activities
  at a seat without unnecessary relocations.
- Incidental ground walks pass in front of driftwood; suitable rocks may occlude
  the legs. Deliberate seat visits retain supported ascent/descent. Keep approved
  hand/foot contact and native source timing/calibration constraints.
- Andy keeps independent activity. Do not wake or interrupt him to manufacture
  social moments. Unattended actions must not rewrite user-customized scenery.
- Preserve responsiveness, saved layouts, reduced motion, visibility suspension,
  pause/restart semantics, input accessibility and nonblocking document overlays.
- Current site appearance deliberately uses light mode, including light actor
  sheets. Dark art remains available for review; changing the site-wide policy
  needs visual approval. Historical performance reports do not grant that approval.

## Evidence and approval

Approved sprite manifests, source inventories and integrity hashes in
`docs/world-preview/` are regression evidence, not automatically regenerated test
fixtures. Relevant tests include `world-assets`, `world-preview`, `world-coastal`,
`world-behavior`, and `world-supported`. Never refresh a baseline to mask a change.
Approved art revisions are the only exception: update the affected entries with
`previousSha256` and `revision` provenance after a decoded-pixel audit, as for the
[seated v2.0.6 alpha cleanup](handoffs/graphite-seated-v2.0.6.md).

Ben's current art is the graphite atlas in `public/sprite-world/graphite/`. The pre-graphite
v1 atlas and its balanced/soft style variants were removed on 2026-12-17 because nothing
loaded them (copies kept outside the repo). The root `public/sprite-world/manifest.json`
stays: the physics reads Ben's frame geometry from it. Entries for those files in
`docs/world-preview/ARTWORK-INTEGRITY.json` are historical.

The three tracked `.screenshots/menu-*.png` files are retained visual references.
New validation captures belong in ignored `.screenshots/world-preview/`; scout
outputs belong in ignored `out/attractor-scout/`. Keep approved references unless
the user authorizes replacing them. Candidate source illustrations under
`docs/world-preview/coastal-source/` and inactive approved art are not disposable
generated output.

Inspect desktop/mobile coastal and alpine captures for world changes. Verify
contact, scale, depth, posture transitions and scene persistence, plus runtime and
asset errors. Headless checks cannot certify physical-device/audio quality or
replace human visual approval. Record a durable design decision here only after
approval, with its rationale and a link to detailed evidence.

## Approved dock welcome

On 2026-12-11 the integrated dock foreground climb, turn/wave and 48 CSS px/s
walk toward Andy were approved for Home deployment. The dock is a foreground
presentation plane; native petting, relaxation and companion controllers own
contact and release into ordinary Living Engine v2. No mandated follow-up is added.
Development playback controls stay off production. See
[implementation evidence](world-preview/DOCK-WELCOME.md) and
[dev controls](world-preview/CONTROLS.md).

## Approved Work divider entrance

On 2026-12-11 the Work pull-up from behind the first safe Experience divider was
approved for production. It uses a local canvas clip at the real divider's bottom
edge, approved Graphite climb frames at Work's normal scale and the native
`ledgeSitDown → ledgeDangle` sit-down, then hands off once to Work's own behavior.
There is no greeting, wave or added travel. Unsafe layouts and reduced motion keep
the instant seat. The review panel stays development-only. See
[implementation evidence](world-preview/WORK-ENTRANCE.md).

## Explore and the scene picker

Explore sits alone under the intro copy. A second row begins with ↳ and
the scene picker. Development adds “· customize world” on that same row.
The chip and the copy keep their positions as the scene options open.

The graphite key keeps its lowercase label and a thin strip of colour at
rest. On touch, the key sinks on contact so it answers before the coast
loads. The pixel skyline builds inside the key. On devices with a fine
pointer and hover, hovering or tabbing to the key previews that same build.
Leaving reverses the slide, and returning mid-slide continues the build.

The stars twinkle independently while the city is visible. Activating
Explore keeps the city lit until the whole intro fades. The phone target
remains 44 px tall. Reduced motion shows the finished
skyline immediately with still stars.

During the coast opening, the top-right “skip” and “home” keys share
Explore's bevel and colour seam. Only the faces move inside the 44 px
targets. If a finger is still on a key when the city arrives, the keys
stay in place through the tap so “take the wheel” cannot inherit it.

On touch, the left stick floats to the thumb in free drive. Horizontal
travel steers and vertical travel controls gas and braking. Holding down
through a stop changes “brake” to “reverse”. The separate drift key stays
under the right thumb so it can be held through a turn. Sidewalks are
mountable with a small rise and loss of speed. Buildings, parked vehicles
and poles remain solid.

## Dock and Work on Home

The Dock buttons share Moonrise’s rim, top highlight and inner shadow.
Only the face tilts toward a fine pointer and presses in on contact. The
target, active dot and tooltip stay put. Reduced motion keeps the press
and skips the tilt. Only Work flips.

With Explore enabled, Work opens a centered dialog named “Choose your path”
for assistive technology. The two cards sit side by side on desktop and
stack in a shorter sheet on phones to leave more of Home visible. Work History
shows three employers on Home’s paper. Ben climbs onto the Databricks rule
at Work’s usual scale and stays seated. Explore the City shows a night
skyline with twinkling stars. Hover or keyboard focus starts each scene
on desktop. On touch both start when the dialog opens. Reduced motion
shows Ben seated and the city still. Escape, Back or an outside tap closes
the dialog and returns focus to Work. The Close button stays available to
screen readers and appears above the cards when focused by keyboard.

Moonrise lifts and turns the Work icon like a coin. A highlight crosses
its rim as the Explore skyline comes into view. The hit target stays put.
The first automatic turn waits 3.2 seconds after the welcome finishes,
then repeats at irregular intervals of about 23–40 seconds. Hover, keyboard
focus and the open chooser hold the skyline. Reduced motion shows it still.

## Approved sketching cadence

On 2026-12-11 the irregular seated sketching cadence was approved. Sketching uses only
the approved `sketch1/2/4/5` poses: variable passages of small strokes, quiet holds,
occasional considered head lifts and rare outward looks (at least 40 s apart, typically
every 1–2 minutes). This replaces the old 4.7 s looping clip. Put-away is unchanged. See
[implementation evidence](world-preview/SKETCH-CADENCE.md).

## Approved compact Work typography

On 2026-12-12 the compact Work presentation was approved for production as is.
Where Experience dividers are too short, Ben climbs onto the end of "Architect"
with the approved divider climb, sits through the native sit-down and lives on
that title at 0.375 scale. He rests, reads, sketches, stretches and takes short
walks. The contact line is the measured x-height top, and his legs may dangle in
front of the final letters. No platforms, underlines or layout changes were added.
Vertical traversal between titles is deliberately absent. The user will design
that interaction before it is implemented. See
[implementation evidence](world-preview/WORK-TYPOGRAPHY.md).

## Approved first-visit welcome and retained Home

With `EXPLORE_PRODUCTION` (enabled 2026-12-18; Ben kept the dock's own waits): a shorter welcome made
of the same approved clips and speeds. Andy's run overlaps Ben's dock climb and
greet (the dock plans against her destination), the holds are 0.3 s, and her
spot sits a little nearer the dock: about 13.8 s at 1440 instead of 22–24 s. It is
interruptible. Explore grounds Ben and keeps Andy in place under a 0.3 s
dissolve, then winds down as usual. A scene click lands on the end state (Ben
beside Andy, facing her) under the same dissolve. Gate off: the welcome above, unchanged.

On 2026-12-12 the first-visit Home sequence was approved for production as is.
The landscape reveal completes with both characters hidden, then holds for 0.6 s.
Andy runs in from beyond the left edge on her native trot/walk, and settles where
Ben's certified dock corridor lands him on the side she faces. After a 0.8 s
pause, the unchanged approved dock welcome plays, Ben pets Andy, and ordinary
life resumes once. It plays once per tab session. Reduced motion shows a still
scene. Andy's run is long on wide desktops (about 8 s at her approved
≈86 px/s trot), and this was accepted. No new art or speed scaling.
Returning to Home shows the existing, retained scene without replaying the
reveal or the welcome. Roll back with `HOME_WELCOME_PRODUCTION=false`. See
[implementation evidence](world-preview/HOME-WELCOME.md).

## Approved Craft sketchbook

On 2026-12-15 the user approved Craft as a quiet sketchbook in Work's 720 px column: a two-line introduction, a Work-style
collection row (heading, hairline, count), one featured study across the
column, curated pairs and mirrored asymmetric rows (a 2:1 large/small pair
aligned on frame edges), then a three-column sheet. Artwork stays square and
borderless on its own tone with 2 px corners; captions are persistent
annotations (`01 / title →` and `seed <hex>`), never overlays. Ben sits on the
collection hairline with the approved ledge seat and sketching cadence, at
Work's scale, desktop only. Rationale, measurements and follow-ups are in the
[handoff](handoffs/craft-living-sketchbook.md).

## Approved Craft arrival

On 2026-12-15 the user chose Candidate A, *arriving at the studio*, for Craft.
On the first Craft visit in a tab session Ben pulls up from behind the
collection hairline at its far end (the approved Work climb, clipped at the
line's real bottom edge), walks a few steps along the line to his usual place,
sits through the native `ledgeSitDown → ledgeDangle` and takes out his
sketchbook; the approved sketching cadence follows. Revisits, reduced motion,
compact widths and unsafe geometry keep the instant seat. No new art. The
alternative *drawn into existence* reveal was not chosen and stays a
development review option only. Roll back with `CRAFT_ENTRANCE_PRODUCTION=false`.
See the [handoff](handoffs/creative-studio-playground.md#craft-entrance).

## Craft reduced-motion follow-up

Production previously animated under reduced motion. Phase II.5 implements a
[bounded seeded still candidate](proposals/craft-reduced-motion.md), not a newly
approved presentation. The complete collection, still-development budgets and
explicit-play controls need human review.

## Phase II.5 review candidates (not approved)

- Craft retains its original featured attractor and support hairline, followed
  by one flow field, charge field and curl flow. The four canonical numbers are
  `01`, `02`, `03`, `05`; the complete original composition lives at
  `/craft/studies`, without a second document actor. This shortens the landing
  without replacing its editorial language or promoting a new hero.
- Motion keeps approved frames and native controllers: Ben approaches Andy's
  established 28-unit petting contact; a certified 10-unit boulder uses native
  step-up/down; seated sequences use native sit, irregular read/sketch, put-away
  and stand before walking along the support. These compositions need movement
  review; no new sprite pixels or frames were made.
- Sandbox offers two restrained variants of the approved coast (no solid props,
  or the original driftwood alone). New arrangements replace obstacles only,
  keep existing ground art and other-scene edits, and await composition review.

Review evidence and deferred interactions: [Phase II.5 handoff](handoffs/creative-experience-refinement.md).

## Approved Home startup

On 2026-12-15 the stable Home shell and faster initial arrival were approved.
Initial scenery reveals over 0.5 s; deliberate environment changes retain the
approved 2.2 s erase/draw treatment. Artwork, composition, native rendering and
character choreography/cadence are unchanged. The scene trigger is present from
static HTML, and unresolved scene actions remain disabled until saved preferences
and runtime readiness are known. See [startup evidence](handoffs/home-startup.md).

## Approved Graphite experience cohesion

On 2026-12-16 the user approved the Phase IV candidate. Craft keeps its selected
Studies opening and arrival, then introduces Graphite as an ongoing creative
project, with a direct contents anchor. Garage joins movement and mechanics;
ASCII Worlds, Generative Lab and Buddy Run remain independent experiments.
Playground groups the four Graphite exhibits before these other experiments,
using existing static captures and editorial rows. Shared typography and concise
copy provide continuity while individual stages keep their own layouts. No
standalone Graphite route, new artwork or runtime changes accompany this direction.
