# Sprite / story branch separation

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

- `codex/world-preview` is the sprite feature baseline. It includes the approved
  character and Andy, typography entrance, all three environments, weather,
  customization/persistence, responsive rendering, grounded companion behavior,
  calibrated rock/log seating, and shared graphite scene transitions.
- `codex/my-story` branches from that baseline and adds only the optional personal
  story: controller, editable captions/timeline, story UI/styles, runtime ownership,
  temporary preference protection, dedicated tests and story documentation.
- The production homepage remains unchanged on both branches. No push or
  deployment was performed. Local review screenshots and the typography study
  remain on disk under `.screenshots/world-preview/`, excluded from Git.

## Shared scene transitions

`lib/world/environment-transition.mjs` is shared sprite infrastructure, with no
narrative dependency. The landscape picker in `runtime.mjs` uses it for meadow,
alpine and coastal. Paper and actors stay outside the layer masks; weather keeps
rendering. Native scene endpoints, reduced motion, pause/resume, rapid selection,
resize completion and buffer cleanup retain the existing runtime lifecycle.

The manual picker transition takes **2.2 simulated seconds**, down from the
previous 3.6-second scene crossfade. Foreground props reveal between 42% and 64%:
about **0.48 seconds** of softened incoming drawing. Thereafter the log/boulders
render directly through the native canvas, leaving the last 36% of the transition
crisp while the remaining environmental marks settle. No art was regenerated,
upscaled or blurred with a filter. Transition scratch resolution stays bounded.

## Validation

- 36 Node tests pass across preview, coastal, grounded companion and shared
  transitions. These retain all approved asset and original vendor hashes.
- TypeScript and the optimized production build pass. Existing entrance/weather/
  navigation/lifecycle and coastal-editor browser regressions pass with no browser
  errors or HTTP failures.
- The graphite browser checks pass: 20 light/dark checkpoints, 126 monotonic mask
  checks, exact native endpoints, DPR-invariant masks, all three picker scenes,
  pause/resize, reduced motion, grounded Andy and no story UI on the sprite branch.
- Browser reports and screenshots are local under `.screenshots/world-preview/`.

## Working on either feature

The branches share the sprite baseline. Future story commits can be reviewed with:

```sh
git diff codex/world-preview...codex/my-story
```

Checkout `codex/my-story` to resume that sequence later. Bring subsequent sprite
fixes into it with `git merge codex/world-preview`; this keeps shared transition
improvements available to the story without shipping story controls with sprites.
