# sack.sh / Coastal Lab v0.14 — first visual candidate

Open `coastal-lab.html` in a modern desktop browser. It is standalone and includes the original v0.12 Scene Studio with its approved Graphite and Labrador assets. Default scene: coastal. Meadow, alpine and Work traversal remain available.

## Review
1. Observe the ocean, foam, dune grass and gulls; change wind or pause ambient motion to inspect. Toggle dark mode.
2. In Scene Studio, choose `driftwood / 1` in the selected-object menu, then `sit on object`. The actor approaches on foot, makes a low hop, settles on the supported trunk, then plays the approved ledge sit/dangle clip. After the dwell it stands and steps off. The companion remains in the existing simulation.
3. Use move scenery or the position, size and mirror controls to adjust the log. Add another via `seatable driftwood`. Test both sides; turn on geometry to see the support rectangle.
4. Save/export, switch to alpine/meadow, return or import. The version-1 scene config accepts an optional coastal scene; older saves missing coastal get the default landscape/objects and initially empty cloud/bird lists. Reset coastal to restore default sky actors.
5. Review `reference/step-extraction-preview.png`; `assets/step-candidate-0..3.png` are isolated transparent crops from the approved four-pose sheet. They are art-only, not a production animation clip. The existing reduced-height jump remains the intended interaction until the new stepping anchors and timing are calibrated.

## Asset architecture
`assets/manifest.json` describes wave, foam, dune-grass and gull frame groups, plus the log's approximate supported trunk dimensions. All scenery WebP files have light/dark variants. Waves and foam use staggered crossfades between authored frames; foam also has a slow vertical oscillation. Dune grass sways through a frame cycle. Gulls flap through four frames. The original cloud actor system is reused. Ocean/horizon are visual layers, not colliders or swimmable water. The log's support rectangle covers the relatively flat trunk, not every branch; it follows scale, position and mirroring. The full visual object remains separately editable.

`src/coastal.js` contains the pure frame and geometry helpers and renderer. `src/scene-editor-coastal.js` and `src/editor-ui-coastal.js` are the patched lab scripts. `build_coastal.py` documents exact baseline patch seams. It requires the existing `sprite-world-editor-v0.12.zip` archive (sibling path or explicit argument). `prepare_assets.py` regenerates derived files from `reference/*-master.png` and `reference/step-approved.png` using Pillow, NumPy and SciPy. The existing approved Graphite/Labrador assets are embedded unchanged in the lab; the handoff's 70 runtime files matched the v0.12 archive byte-for-byte.

## Tests
`node --test tests/coastal.test.js`: 2 passed. Original v0.12 suite: 73 passed, run against the unmodified extracted baseline. `python tests/browser.py` (Playwright + Chromium): tested default log approach, low hop (30.65 logical px measured rise), ledgeDangle, changed rendered frame, dark theme, save/restore using an in-memory storage adapter, alpine switch, adding/removing a log and Work-mode hang regression. Screenshots saved in `reference/`.

## Limitations / next pass
Visual candidate only. The baseline is the approved Codex handoff, not a checkout of the subsequent live integration. No Next.js changes. The log collision/seat surface approximates artwork and branch tips are not independently collidable. Default seat approach is tested; arbitrary resized/overlapping props, both approaches, and long autonomous sessions need further visual/functional review. The shortened hop is scoped to coastal seat plans; ordinary obstacle bypasses still use baseline navigation/jumps. Ocean movement is layered sprite animation, not a physical water simulation. Current browser testing does not verify native file:// persistence or touch gestures. The stepping artwork is not yet anchor-normalized, and no new motion has been inserted into the approved atlas.
