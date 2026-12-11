# Graphite — minimal direct world editing

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

Implemented from the direct-editing / minimalist-UI brief on `codex/world-preview`.
The production homepage, typography, approved artwork, original engine modules
and separate `codex/my-story` branch remain intact. Nothing is deployed.

## The interface

The primary editor is only three compact text rows: customize, scene and add.
There is no panel background, shadow, divider, item accordion, object dropdown,
coordinate form, checkbox or visible keyboard guide. Play/pause is an icon beside
the toggle and remains usable when editing is closed. It does not enable or close
editing. Add choices use approved scene-native art:

- Alpine: cloud, rock, grass.
- Coastal: cloud, driftwood, dune grass.

The scene picker offers alpine and coastal. Older saved meadow selections open
alpine; their meadow layout remains archived in v1 storage, and existing alpine
and coastal layouts are preserved.

Adding selects the new item. Hovering editable foreground art gives a faint
outline and grab cursor. Select and drag directly, click empty space or press
Escape to deselect, and use Delete/Backspace to remove. An active selection takes
priority in overlaps. Ground objects retain their height; clouds move in both
axes. Seats remain inside the existing walkable corridor.

One reusable contextual toolbar contains only a thin scale slider, horizontal
flip icon and remove icon. No object names, headings, labels or drag handle appear
in it. Accessible names and native tooltips identify the controls. The toolbar
follows visible sprite bounds, selects an above/below/side placement, avoids
cached copy/menu/Dock rectangles and clamps within the viewport. It hides during
dragging and immediately on deselection, removal or leaving editing. Native
slider and button interactions cannot start an object drag.

The old sit action is gone from the UI. Existing autonomous seating and its
internal action remain available without adding a character interaction system.

## Implementation

- `components/WorldEditorToolbar.tsx`: one contextual control group and restrained
  play/pause/flip/remove SVG icons. Mobile targets remain 44px high.
- `pages/world-preview.tsx`, `WorldPreview.module.css`: three unboxed rows, no
  central settings form, selection-only status projection, independent pause,
  canvas keyboard focus and hidden accessibility instructions.
- `lib/world/scene-objects.mjs`: shared scene palettes, source presets and scale
  limits. Native rock/grass additions reuse already decoded native artwork.
- `lib/world/scenery-edit.mjs`: CSS/world/source drag conversion, small cached
  alpha hit maps, visible bounds, overlap priority and toolbar placement.
- `lib/world/runtime.mjs`: existing instance-owned rendering, model, scheduler,
  geometry, selection and persistence. Alpha maps use a reused 48×48 canvas once
  per decoded asset and union wind frames; no animation-time pixel reads. Cloud
  interiors are selectable while transparent frame padding is ignored. Selected
  bounds stay easy to grab. Hover uses the existing animation frame when running.
- `lib/world/scene-config.mjs`: optional cloud mirror state in the existing v1
  schema. Old records are byte-equivalent after validation when mirroring is not
  enabled. Clouds and boulders now render their mirror state without modifying
  vendor modules or pixel values. Mirrored rocks also reflect their seating crown
  without changing their support height or collider width.

Source transforms remain authoritative. React receives only a derived selected
item on discrete actions, rather than a second persistent world model or frame
updates. Drag previews save once on release; cancellation, capture loss, resize,
scene changes, visibility suspension and unmount restore unfinished placement.
Scaling and flipping preserve the world anchor and retain drifting cloud positions.

Keyboard users can focus the canvas and press Enter / Shift+Enter to cycle
objects, use arrows (Shift for larger steps), Escape to deselect, and Delete to
remove. Native range-key behavior is preserved. Escape also works from the range,
with focus returning to the editor. Closing restores focus to the customize
trigger when appropriate. There are no additional editing modes or visible guides.

Normal-mode scenery cannot be accidentally transformed. Ben walking/petting,
Andy, name tags, weather, wind, wave/foam cycles, theme, reduced motion, offscreen
suspension and route cleanup remain under the original runtime. Explicit additions
reveal the relevant sky/ground layer if an older saved configuration hid it. Saved
weather remains valid internally; there is no replacement centralized weather form.

## Validation and review

- 44 Node tests pass, including both approved asset inventories and all original
  vendor-source hashes, projection/physics, palettes, cloud-mirror backward
  compatibility, alpha hit behavior and viewport-safe toolbar placement.
- TypeScript and the production build pass. Optimized editor, direct-drag and
  scene-picker browser checks pass with zero browser errors or HTTP failures.
- `world-customization-browser.mjs` checks all scenes and supported additions,
  direct selection, native scaling, flipping, removal, persistence, transparent
  padding, keyboard selection and focus, independent pause, hidden-layer saves,
  all three UI states, both themes and 320/390/667/1440px boundary placement.
  Retired meadow saves migrate to alpine with either state of the earlier
  coastal-default migration marker, preserving all three stored layouts.
- `world-scenery-edit-browser.mjs` covers dragging, overlaps, touch, cancellation,
  one save per drop, scene isolation and moving an occupied log through physics.
- Existing entrance/weather/navigation/lifecycle, coastal seating/editor, and
  Ben/Andy hover browser regressions pass. Sitting tests call the internal action.
- Local `minimal-editor-*.png` images cover normal, enabled/unselected and selected
  states. `minimal-original-home-reference.png` captures the original homepage for
  visual cross-reference. These files are ignored review artifacts, not assets.

Physical touch hardware, Safari/Firefox and long-duration profiling remain the
existing follow-up checks. No art, stepping animations or new physics are included.
