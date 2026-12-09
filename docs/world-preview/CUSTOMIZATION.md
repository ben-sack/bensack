# Direct world customization

On `codex/world-preview`, **customize world** sits beneath the home copy with the
live playground's minimal text rows. Select meadow/alpine/coastal, or add clouds,
driftwood and dune grass. Pause/resume remains available. Andy is always present.
The production homepage and independent `codex/my-story` branch are unchanged.

## Move and remove

With customization open, select an item directly in the scene and drag it. Its
outline and small floating label identify the selection. **Remove** is beside it;
the label is also a drag handle for overlapping scenery. Select empty space or
use × to deselect. The active selection has grab priority in overlapping bounds,
so a newly added plant can be moved even if it is behind an existing log.

Clouds move in both axes. Ground props move horizontally and retain their ground
height, including existing elevated logs. Physical seats stay within the current
walkable corridor. Nothing is rescaled by dragging, and ground props cannot be
accidentally left floating in the sky. New clouds use a visible lower sky position
on narrow viewports, and spawn beside the copy in short windows.

The coordinate sliders are removed. Optional **item options** retains a selection
menu for keyboard access, size, mirroring, local cloud weather and the existing
seating action. Arrow keys move the selected item (Shift moves farther), while
Delete/Backspace removes it. Text inputs and selects keep their normal keyboard
behavior. Escape cancels an unfinished drag and deselects.

Outside customization, normal walking/petting and the existing cloud dragging
remain available. Touch disables native canvas panning only during editing;
selection/removal remains usable on small screens. The menu keeps its soft paper
backing, with no bordered card. Optional details collapse when adding an item.

## Persistence and lifecycle

`scenery-edit.mjs` converts CSS-pixel drags back to normalized v1 coordinates,
including responsive seat clamping. `runtime.mjs` reuses the current canvas,
composition, geometry and pointer-capture paths. It previews in memory without
React frame updates or storage writes. One save happens after a moved item is
released; selecting without moving does not save.

Escape, pointer/touch cancellation, lost capture, resize, scene changes, closing
customization, visibility suspension and unmount roll back unfinished placement.
Source layouts, other scenes, saved weather and size/mirroring remain intact.
An occupied support invalidates through the existing fall/landing physics; a
new collider overlapping Ben is deferred while navigation steps him clear. Rock
activity choices pause during a drag, without introducing a new simulation loop.
Andy remains grounded and never receives obstacle jump geometry.

The v1 schema, approved artwork and vendor source hashes are unchanged. Wind and
global weather engine APIs still exist; the main menu exposes only scene/add
controls and optional item settings. The old companion-removal preference remains
valid data, while the preview always enables Andy.

## Validation

- 40 Node tests pass: existing preview/coastal/companion/transitions plus drag
  projection, grounded placement, clamping, sky bounds and overlapping selection.
- TypeScript and the production build pass. Optimized direct-edit and scene-picker
  browser checks pass with no browser errors or HTTP failures. Existing
  entrance/weather/navigation/lifecycle and coastal
  low-hop seating/editor/persistence browser regressions pass.
- `world-scenery-edit-browser.mjs` verifies mouse and touch, both cloud axes,
  foreground dragging, floating removal, keyboard move/delete, one save per drop,
  no saved drafts, Escape/touch/resize cancellation, reload, overlapping selection,
  scene isolation and exact restoration of the original saved layout.
- Its development run also drags Ben's occupied log and observes physical descent
  without a position snap or a dog jump. The original modified-seat regressions
  remain covered separately.
- `world-customization-browser.mjs` checks the minimal panel, cloud size/weather,
  old companion preferences, both themes and 320/390/667/1440px pointer targets.
  Screenshots and reports are local under `.screenshots/world-preview/`.

## Character name tags

Hover Ben or Andy for a small matching name tag. Tight bounds for every approved
pose were derived from unchanged light/dark atlas alpha in `actor-bounds.mjs`.
The browser does no pixel reads. `actor-hover.mjs` applies the current renderer's
facing, anchor, scale and pose offset. The existing draw loop positions one
pointer-transparent tooltip, without React frame updates. It hides on exit,
touch, drag, offscreen suspension, cleanup and when a moving actor leaves the
pointer. `world-hover-browser.mjs` covers both themes, perching, ground poses,
pointer exit, moving away, touch and mobile bounds.
