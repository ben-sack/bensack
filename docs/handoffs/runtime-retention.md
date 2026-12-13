# Workstream A — runtime retention

## Baseline and ownership

- Common baseline: `aec280beea411dce228105074c92b742c8eaf9f6`.
  Fetched `origin/main` before implementation; it exactly matches the audit,
  with no subsequent commits.
- Branch: `codex/runtime-retention-hardening-a`.
- Worktree: `runtime-retention-a` (isolated OpenCode worktree).
  The pre-existing suggested branch/worktree was not modified.
- No merge, push, deployment, dependency update, artwork change, Craft production
  change, flag restructuring or canonical documentation edit is authorized by
  this handoff. Integration owns canonical documentation updates.

## Decisions / integration contract

`useRouteRetention(active, ttl, retainInactive = true)` owns one explicitly admitted residency slot.
It returns `{resident, generation}`. Mount only when resident, use generation as
the subtree key, and pass active to the environment. A delayed timer cannot resume
an expired runtime: route render checks the wall-clock deadline before children
commit. Timer, visibility and focus sweeps dispose inactive subtrees; repeated
sweeps are idempotent. No runtime object is stored in this hook.

`RetainedEnvironment` provides hidden/inert DOM isolation, not simulation control.
An adapter must implement its own suspension in a client layout effect, and final
disposal in its mount effect cleanup. It must fence module arrival and late asset
completion against current activation/disposal. The intended adapter interface is
`suspend()`, `resume()`, `dispose()`, optional resource diagnostics and a small
value-only memento. No framework, registration registry or global runtime cache.
Home's existing shell/adapter remains compatible and uses the same residency
hook. `_app` passes `retainInactive=false` on `/dev` and archive routes, immediately
disposing both production slots even if they were already inactive. Review worlds
therefore do not coexist with hidden production canvases or ambiguous inspectors.

Integration pattern (not an instruction to retain Craft without measuring it):

```tsx
const slot = useRouteRetention(active, inactivityLimit)
return slot.resident && <RetainedEnvironment active={active} name="environment" key={`environment:${slot.generation}`}>
  <Environment active={active} />
</RetainedEnvironment>
```

Each admitted slot needs an explicit budget/lifetime decision. Do not turn this
into a map keyed by arbitrary URLs. The current production app admits exactly
Home and Work; retained page code and props are cleared on eviction.

**Craft integration dependency:** integration can adopt the hook/shell, but must
first implement Craft-specific animation cancellation, canvas release and restore.
Do not merely hide a running gallery. No Craft file was modified here. `_app.tsx`
is shared integration territory: reconcile this branch's Work slot with Craft's
chosen lifecycle, rather than independently retaining every page.

**Work:** retain the bounded component and its document runtime, not a second
snapshot-only actor engine. Preserve Next's actual Work component and latest Work
page props (including SSG image metadata); never substitute another route's props.
First visit keeps approved reveals and climb. Leaving completes the document,
cancels/restores scrambled text and establishes all sections, including unvisited
below-fold content. The first leave remounts only the content presentation subtree;
the canvas/runtime is outside that key. Completed entrances are remembered
separately from residency. Interrupted climbs return to a certified seat.
Session bits live only in the Work client module, not local/session storage;
reload/new document resets them. Home's separate tab-session welcome is unchanged.

Work suspension cancels intent, retires traversal/activity, disconnects all runtime
subscriptions, stops the existing scheduler and zeroes canvas dimensions.
Safe in-flight artwork may finish but cannot begin an activity, allocate a display
buffer or build alpha envelopes while suspended. Resume rebuilds deferred envelopes,
measures current DOM/viewport/motion/terrain and places a safe seat. Previous
semantic support is preferred, then normal certified placement, else suppression.
Cached raw y coordinates are never restored. Existing conservative collision
checks and compact no-vertical-traversal policy remain authoritative.

Alpha-hit/extent owners expose a minimal `releaseBackingStore()` operation:
zero/drop their scratch canvases while preserving numeric cached masks/profiles.
Home and Work invoke it during suspension. Final disposal also clears the CPU
caches. This avoids retaining a hidden scratch backing store or regenerating
immutable alpha profiles on every return. The additional production boundaries
are `scenery-edit.mjs` and the resource-owner class in `typography-terrain.mjs`;
no typography flag, artwork or terrain/contact policy changed there.

**Home hardening:** defer scene-change publication that completes while inactive,
block hidden customization completion and quiet-activity admission, explicitly
fence update entry, cancel accelerated review continuation, make disposal
idempotent, and buffer late React status publication until activation.

**Resources:** retain per-instance asset owners. No mutable manifests are shared.
No shared image pool is introduced without evidence that the browser is actually
retaining duplicate native decoded surfaces. HTML image objects and aggregate
RGBA dimensions cannot establish that; Chromium can share/purge decoded surfaces.
`WorldAssets.resources()` reports referenced images and explicitly estimated RGBA
bytes, separately from cumulative decode counters. Both route slots are finite,
lazy and time-bounded; optional packs remain lazy and instance-local.

Keep Home's ten-minute inactivity policy for this pass. Work uses **two minutes**:
the baseline Work owner references two images with ~36.8 MiB of aggregate RGBA
dimensions, while its complete revisit entrance costs ~6.37 seconds. A brief,
explicit slot captures a substantial latency improvement without copying Home's
ten-minute resource lifetime. This is not an assertion of duplicate native decode
residency; shared URLs may share browser-native storage.
No memory-pressure-event dependency. No immutable cache headers on unversioned
artwork URLs, service worker, asset database or content-addressing change.

## Baseline measurements

Untouched production build, Chromium/CDP, 1440×900 DPR 1, Node 22.22.2:

- Cold coherent Home: 2700.7 ms; 30 decodes; 11 manifests; 41 sprite requests;
  2,269,870 encoded sprite transfer bytes.
- Home return via Work: 5.9 ms; via Craft: 79.7 ms.
- Four further returns: Work 3.3/3.4 ms; Craft 78.6/81.7 ms.
- All returns: zero Home draws while away, new Home canvases, sprite decodes,
  sprite requests or manifest fetches.
- Home-only estimated decoded dimensions: 92.1 MiB. Cumulative decode work after
  six cycles including Work: 202.6 MiB; **not resident memory**.
- Post-GC final JS heap 6.47 MiB; 212 DOM nodes; 345 listeners.
- Evidence: ignored `runtime-a-baseline/home-retention/baseline.json` and captures.
- First 50-cycle baseline attempt was terminated by the execution tool's 120 s
  deadline, not an application assertion. Rerun uses a longer execution deadline.
- Live production header check (`curl --head` for the Graphite atlas) still returns
  `cache-control: public,max-age=0,must-revalidate`, ETag and 445,538 encoded bytes.
  Changing this unversioned URL to immutable caching remains unjustified.

### Fifty-cycle baseline (100 additional Work visits)

- Work seated-presentation mean: 6372.65 ms.
- Home canvas identities: 1; Work: 102 including the initial visits.
- Decodes: 234 total, 4 per cycle; post-GC Home image objects stable at 30.
- Post-GC heap at cycles 10/20/30/40/50: 6.91/6.57/6.40/6.46/6.45 MiB.
- Listener counter: 346 → 538; approximately +4/cycle already on untouched main.
- Aggregate owned-process RSS at cycles 10–50: 670/565/562/554/506 MiB.
  This includes extra renderer/browser/utility processes and shared pages, varies
  with process aging and is not a resident image-memory measurement.
- No application/HTTP errors. Evidence:
  `runtime-a-baseline/runtime-retention/baseline.json`.

### Intermediate implementation findings

An initial after build completed 50 cycles: one Home and one Work canvas,
zero repeat decodes, 32 stable image objects (Home+Work), ~128.9 MiB summed RGBA
dimensions. Work seated return mean 32.78 ms. Heap cycles 10–50:
6.91/6.94/6.96/7.10/7.12 MiB; listener counter +4/cycle, comparable to baseline.
The final simulated-expiry assertion then failed because both retained siblings
had the same numeric React key. Route-prefixed generation keys fix orphaned DOM
during generation replacement. A focused rerun with expiry passed; the complete
final production run must use the fixed keys and selected two-minute Work budget.

Static review did not prove the source of the aggregate listener slope. Runtime
subscriptions have matching removal; repeated MediaQueryList targets and Framer
internals are candidates, not established causes. Framer 10's viewport feature
also discards its observer unsubscribe on mount in the installed dependency.
Dependency repair belongs to coordinated reliability work; do not attribute the
listener slope or native memory to it without target-level evidence.

The first final Home sample was slower (3650 ms cold vs the earlier 2701 ms
baseline, Work/Craft Home returns 16/213 ms vs 6/80 ms). Requests, bytes and decode
counts were identical. This is not dismissed as machine noise: alternating
untouched/current cold controls are required before asserting no cold regression.

Alternating controls subsequently measured baseline 2787.9/2706.3/2706.1 ms and
current 2782.7/2726.8/2713.3 ms (mean 2733.4 → 2740.9 ms). All six fresh production
sessions decoded 30 images and fetched 11 manifests with no errors. These
overlapping ranges do not reproduce a meaningful cold regression.

A second alternating control (after scratch-canvas release) measured baseline
2981/3893/2929 ms and current 3002/3066/2919 ms under higher machine load; again
identical 30 decodes / 11 manifests and overlapping ranges (one baseline outlier).

## Late defects found and fixed during validation

- Colliding numeric React keys for Home/Work generations (see above).
- Inactive construction left a 300×150 default backing store (Work and Home);
  zeroed at construction/suspension.
- Home disposal during the dynamic welcome/preview imports could still create a
  scheduler; fenced after each import.
- Pending `addCloud`/`addObject` could publish after a suspend→resume round trip;
  fenced by a suspension revision.
- A view resized while initial artwork was decoding (or while suspended) was not
  recomposed; `resize()` now recomposes whenever the composed view is stale, and
  readiness recomposes for the latest view.
- The typography text-metrics canvas retained a 300×150 backing store; it is now
  0×0 (measureText needs only a context).
- Development `review()`/`replay()` and stretch admission could act on a
  suspended runtime; fenced.

## Final measurements (final build, 1440×900 DPR 1)

| Measure | Untouched baseline | This branch |
| --- | ---: | ---: |
| Cold coherent Home (alternating, mean of 3) | 2733 ms | 2741 ms |
| Cold decodes / manifests | 30 / 11 | 30 / 11 |
| Home return via Work / Craft (`world-home-retention`) | 6 / 80 ms | 3–11 / 76 ms |
| Work return to seated actor (50-cycle mean) | 6373 ms | 13.4 ms |
| Repeat decodes over 50 cycles | 200 | 0 |
| Work runtimes created over 50 cycles | 102 | 1 |
| Home/Work draws while the other route is active | 0 / n.a. | 0 / 0 |
| Live sprite image objects, post-GC, on Home | 30 | 32 (+Work Graphite, bird) |
| Summed RGBA of those images (estimate) | 92.1 MiB | 128.9 MiB |
| Post-GC JS heap, cycles 10→50 | 6.91→6.45 MiB | 6.80→6.96 MiB |
| DOM nodes, cycle 50 | 207 | 463 (retained Work DOM) |
| `JSEventListeners`, cycles 0→50 | 346→538 | 358→556 |
| Non-zero canvas backing stores while on Home | Home only | Home only (Work 0×0, no scratch) |

Evidence (ignored): `.screenshots/world-preview/runtime-a-baseline/`,
`runtime-a-cold-control/`, `runtime-a-release-check/`, `runtime-a-final2/`,
`runtime-a-production/`, `runtime-a-dev*`.

**Native memory (honest limits).** Largest-renderer RSS at cycle 50 was ~195 MiB
on baseline vs ~264 MiB and ~412 MiB in two branch runs (the latter rose
377→412 MiB over cycles 10–50; the former fell 367→264 MiB). RSS was sampled with
`ps` for CDP-reported Chromium processes; it includes shared pages and process
aging and was not attributed to images, GPU or canvases. No Chromium
memory-infra/tracing dump was taken; no physical-device or WebKit measurement
was made. The higher steady-state renderer RSS is consistent with intentionally
keeping Work's DOM, runtime and two decoded atlases resident for up to two
minutes, but it is **not proven bounded** by RSS alone. The listener counter
slope (+~4/cycle) and heap trend match baseline; no sustained lifecycle growth
in runtime/canvas/image/decode counts was observed.

## Validation commands and results (macOS, Node 22.22.2, Chrome)

- `npm run check`: TypeScript + 215/215 tests (206 baseline + 9 new across
  `route-retention`, `document-retention`, updated `world-home-welcome`).
- `npm run build`: passes. First Load JS `_app` 55.6 → 56.4 kB, `/work` 150 → 152 kB.
- `npm run test:browser -- --skip-build`: all 4 checks pass (`world-home-browser`,
  `work-world-browser --production`, `world-home-traversal-browser`,
  `world-home-retention-browser retained --assert`).
- `scripts/runtime-retention-browser.mjs` (production, 50 cycles + simulated
  missed-timer expiry of both slots, verifying no orphan canvases): pass.
- `scripts/runtime-retention-matrix.mjs` (production): 1440/640/552/551/390/402/
  430/320×300 at DPR 1–3; responsive terrain change, DPR change and reduced motion
  while Work inactive; history back/forward; 10 scene changes interrupted by
  navigation; rapid navigation during Work establishment; real decode completing
  while Home is suspended (welcome not claimed, plays on return); `/dev` and
  archive isolation: all pass.
- `scripts/runtime-retention-expiry-browser.mjs` (production, real wall clock):
  both slots evicted at 600 s; Work and Home rebuild; no Work climb replay.
- `scripts/runtime-cold-browser.mjs` (alternating untouched/current): see above.
- Development: `runtime-retention-packs-browser` (late reading/expression pack
  completion while suspended cannot start activity; pack reused on return),
  `work-entrance-browser`, `work-typography-browser`, `work-world-browser`,
  `world-home-welcome-browser`: all pass.

**Assertion changes (deliberate, semantic):** four existing browser checks
asserted that Work's canvas is destroyed on leave and climbs again on return
(`world-home-browser` single-canvas check, `work-entrance-browser` §11,
`work-typography-browser` §12, `work-world-browser` route revisit). Each now
asserts the stricter retained contract instead: same runtime, connected but
hidden + inert, 0×0 backing store, `running=false`, zero scheduler frames while
away, one loop and unchanged listener count after return, and no replayed climb.
`world-home-welcome.test.mjs` source-shape assertions follow the shared hook.

## Not covered / limitations

- No WebKit/Safari or physical-device testing; mobile is Chromium emulation.
- Background-tab timer throttling is covered by the wall-clock deadline logic
  (unit tests + simulated clock jump), not by a real throttled background tab.
- Orientation change was exercised as a viewport-dimension change only.
- No visual design change is intended; captures of Work returns (1440, 390 px)
  and Home return were inspected and match first-visit composition. Human
  review is still required for the established-document return (no reveal).
- An isolated detached control worktree `runtime-retention-a-control` (baseline
  `aec280b`, used for alternating cold controls) was left in place; its server
  is stopped. Remove it with `git worktree remove --force` when no longer needed.

## Integration dependencies / out-of-scope notes

- `_app.tsx` is shared with the Craft workstream; reconcile slots there.
- Framer Motion 10 viewport feature discards its unsubscribe (dependency issue,
  reliability workstream). Not changed here.
- Changes outside the listed primary scope: `lib/world/scenery-edit.mjs` and
  `lib/world/typography-terrain.mjs` (resource-release only; no policy change),
  `lib/world/document-geometry.mjs` (adds `semantic` support id), and the four
  browser harness updates above.

## Recommendation

Functionally ready for integration review: lifecycle, eviction, restoration and
regression checks pass, and Home's shipped gains are preserved without a
measurable cold regression. Before production release: (1) human visual approval
of the Work return presentation; (2) a native-memory check (Chromium memory-infra
or physical devices) of the retained-Work steady state, adjusting
`WORK_RETENTION_MS` (2 min) if the cost is material. No merge or deployment
was performed.
