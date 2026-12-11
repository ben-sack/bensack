# Andy bow, stretch and invitation — v0.22.3

> Historical implementation/review record. Current release status is in
> [PROJECT_STATE](../PROJECT_STATE.md); portable commands are in
> [DEVELOPMENT](../DEVELOPMENT.md). Earlier branch/deployment claims describe their checkpoint.

Integrated into the existing companion/action runtime on `codex/world-preview`.
Original dog, human, gait, scale, typography, saved worlds and scene transitions
remain intact. No seated petting, story integration or deployment is included.

## Local review

Open `/world-preview?behaviors=1`, expand **behavior review** and resume the world.
Use **play bow + wag**, **stretch Andy**, or **invite fetch**. The optional Andy
direction control tests left/right mirroring for bow/stretch; an invitation
always faces Ben. The normal homepage has no additional controls.

Andy needs clear ground, a standing/resting pose and space for his full forward
paws and rear body. Walking, petting, shelter, active fetch, held/flying props,
protected human activities and blocked geometry decline the request. Visible
props count even while their human collisions are deferred after editing. Sleeping or
sitting uses the existing wake/stand-up clips first. Cancellation safely returns
to the ordinary companion renderer; scene changes retain existing prop cleanup.

Bow owns only Andy. Ben's navigation and living behavior continue, including
while bow assets decode. A bow yields if Ben enters its footprint or begins an
incompatible activity. Invitations stand fully before asking the existing fetch
planner to take ownership. Fetch may decline if eligibility or the route changes;
it does not teleport either actor or create another prop.

## Reusable APIs and tuning

```js
await runtime.requestAction('playBow')
await runtime.requestAction('dogStretch', { facing: -1 }) // optional mirror
await runtime.requestAction('inviteFetch')
runtime.cancelAction()

// Session-local opt-in; no saved-world schema changes.
runtime.configureCompanionBehaviors({
  timing: { playHoldSeconds: 1.5, stretchHoldSeconds: 1.1 },
  autonomy: { afterWakeStretchChance: 1 },
})
```

Initial settings can also be passed as `createWorld({ ..., companionBehaviors })`.
The policy does not mutate existing quiet/active tuning, companion modes or gait.
A wake can finish its follow/wag intent before the first safe idle offers a
stretch. Beginning another sit/sleep discards that pending offer.
Timing updates apply to the next action, so an active clip cannot jump phases.

| Setting | Default | Meaning |
| --- | --- | --- |
| `timing.lowerFps` | 10 | Six lowering cells |
| `timing.riseFps` | 10 | The same six cells reversed |
| `timing.wagFps` | 32 | Twenty-four held wag cells |
| `timing.playHoldSeconds` | 1.5 | Two complete wag cycles at default FPS |
| `timing.stretchHoldSeconds` | 1.1 | Static `bow5` hold |
| `autonomy.playPerMinute` | 0 | Eligible play-bow rate |
| `autonomy.invitePerMinute` | 0 | Eligible invitation rate |
| `autonomy.afterWakeStretchChance` | 0 | Stretch once at a safe idle after wake/stand-up |
| `autonomy.cooldownSeconds` | 0 | Optional minimum interval between automatic requests |

All new autonomous triggers default to **off**. The default path consumes no new
random draws and requests no bow assets. Configured per-minute rates use the
existing fixed-step loop and only eligible windows; there are no new timers or
simulation loops. Reduced-motion pause and offscreen suspension still apply.

## Files and artwork

- `public/sprite-world/bow/`: exact approved manifest and two PNG atlases; loaded
  lazily, separate from the original dog and fetch retrieval textures.
- `lib/world/behavior/bow.mjs`: exact supplied phase/footprint controller, wrapped
  in the same private registry pattern as the other packs.
- `lib/world/bow-settings.mjs`: timing adapter and opt-in policy; derives metadata
  without changing the approved manifest or pixels.
- `lib/world/behavior-world.mjs`: dog ownership, safe preparation, footprint and
  actor-overlap checks, cancellation, rendering, invitation handoff and policy.
- `lib/world/runtime.mjs`: dog-only scheduling, petting exclusion during ownership,
  tuning API and weather safety. Existing fetch weather tuning stays intact.
- `components/WorldBehaviorReview.tsx`: optional review buttons and direction.
- `scripts/world-behavior.test.mjs`, `world-bow-browser.mjs`,
  `world-bow-production-browser.mjs`: integration and visual acceptance checks.
- `BEHAVIOR-INVENTORY.json`: source and asset byte checks, including baseline Andy
  provenance. Existing source/asset inventories remain checked separately.

## Validation and visual evidence

- 67 repository Node tests pass, including ten new bow integration tests. These
  exercise default endpoints/timing, both directions, both wag cycles, wake and
  stand-up preparation, static stretch, human navigation, delayed loading,
  completed invitation/fetch, props, clearance, cancellation, weather and tuning.
- 16 supplied bow/fetch/handling reference tests pass separately.
- Chromium passes real-time playback in both themes and facings, fixed root,
  continuing human movement, exact body/front-paw pixels across the wag, static
  hold, completed invitation/fetch/reward, scene/weather cancellation, actual
  mobile touch cancellation, resize and route cleanup. No page errors or failed
  requests. Existing entrance/weather/navigation/lifecycle, object handling/fetch
  and direct scenery editing/persistence browser suites also pass.
- TypeScript and the optimized production build pass. Optimized public UI
  checks pass for bow, quiet stretch, completed invitation/fetch, lazy artwork
  and no private inspector. Optimized scene transitions, mobile reduced motion,
  customization and saved-world compatibility pass as well.

Ignored review captures are in `.screenshots/world-preview/`:
`andy-bow-light-1.png`, `andy-bow-light--1.png`, `andy-bow-dark-1.png`,
`andy-bow-dark--1.png`, `andy-quiet-stretch.png`,
`andy-invitation-fetch-return.png`, and `andy-bow-mobile-touch-cancel.png`.

Clearance remains a conservative envelope, and interruption returns to idle
without a partial rise, as in the supplied pack. No obstacle repositioning or
new locomotion is added. Physical mobile hardware and Safari/Firefox remain
follow-up platform checks.
