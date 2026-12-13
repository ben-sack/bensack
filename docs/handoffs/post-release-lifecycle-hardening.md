# Focused post-release lifecycle hardening

2026-12-13. Base: released main `193debf`. Local branch:
`codex/post-release-lifecycle-hardening`. User approved the reviewed result and
authorized commit, main merge, push and deployment on 2026-12-13. All three
released feature gates remain enabled and unchanged. Deployment/CI results must
be verified after the authorized push; this report records local evidence.

## Craft retention expiry

The release pool trusted its timer; `claim`, `has` and budget operations could
adopt expired artwork if browser timer delivery was delayed. The pool now sweeps
wall-clock expiry synchronously on claim/presence/stats, release, drop and limit
enforcement. Expired values are disposed exactly once, accounting is reduced,
and the earliest remaining deadline is rearmed. Expired entries are removed
before priority/byte admission, so fresh low-priority artwork does not lose to
an expired high-priority entry. A disposed value cannot renew itself.

Mounted cards also reference parked handles. A synchronous expiry can invoke
`onEvicted` during claim; the controller now claims before dereferencing the
handle, reconstructs if it was expired, and cannot re-park a disposed handle
during deactivation or destroy. Tests execute the actual controller source with
minimal DOM/runner hosts and a deterministic clock.

## GenArt scheduler error cleanup

A frame exception previously removed the job but bypassed the last-job stop
path, retaining the visibility listener. Failure now uses the ordinary stop
path. A `finally` requests the remaining work even if the error reporter throws;
a failed final job leaves zero jobs, frames and visibility listeners. Tests also
cover restart, idempotent stop and a surviving job after a throwing reporter.

## Browser teardown

Before the launcher fix, close diagnostics repeatedly showed a non-stdio
`Socket` whose descriptor exactly matched `chrome.stderr` (five sequential real
Chrome sessions). Node represents a subprocess pipe as a Socket. Chrome's
launcher `exit` does not ensure EOF when a descendant inherits stderr.
The launcher now explicitly destroys its owned diagnostic pipe after process
termination, rather than waiting for every inherited writer to close it.

A deterministic fake-Chrome fixture leaves a live descendant holding stderr:
the release launcher fails the new assertion; the fixed launcher passes. The
historical intermittent 10-second hang itself was not reproduced in this run,
so this establishes a concrete matching resource-ownership defect, not proof
that every historical hang has this cause. The watchdog is retained unchanged
in duration and exit-code semantics.

Every closed focused session writes `teardown.json`. Managed reports embed the diagnostic
under each check, with explicit `watchdogActivated: false/true` (`null` if absent).
A forced post-close interval verified `true` and exit **7**, preserving a failure.
Normal browser checks so far have all reported `false`.
Watchdog use does not suppress assertion failures or extend runner deadlines.

## Cross-route memory investigation

The previous integrated measurements are in
[the release handoff](performance-lifecycle-release.md#combined-route-measurements).
They compare the pre-integration baseline with the release, not this hardening:

| Measurement | Desktop release | Emulated mobile release |
|---|---:|---:|
| Post-GC JS heap | 7.52 → 8.01 MiB (cycles 10–50) | 7.34 → 7.52 MiB (10–30) |
| Largest renderer RSS while cycling | 275–433 MiB | 378–411 MiB |
| Pre-integration baseline renderer RSS | 223–247 MiB | 275–305 MiB |
| Retained Craft canvas backing estimate | 12 canvases, aggregate ~0.91 MiB + 1.87 MiB scratch canvas | 7 canvases totaling 1.42 MiB + 1.87 MiB scratch |

The original desktop handoff's `12× 0.91` notation is ambiguous. The fresh
same-viewport probe reports **12 canvases totaling 0.91 MiB**, so it must not be
multiplied into a 10.92 MiB claim. The mobile release's seven retained canvases
total **1.42 MiB**, also an aggregate. Historical raw artifacts are not present in
this checkout; the repeat provides the explicit aggregate accounting. Scratch's
canvas is 1.87 MiB by dimensions; its separate ImageData buffer adds another
~1.87 MiB. Algorithm histograms/particle state are separate from canvas backing
estimates and contribute to pool byte admission. After 125 seconds idle on desktop, Work/Craft expired,
heap was 6.68 MiB and renderer RSS 214 MiB in the release integration run.

Three measurements have different meanings:

- Referenced sprite RGBA and canvas backing bytes are dimension-based estimates.
  They can count the same URL twice and do not measure native residency.
- CDP post-GC JS heap measures JS objects; it omits much image/canvas/native
  allocation and may exclude external typed-array backing storage. The optional listener probe adds weak bookkeeping and stack strings,
  so its heap and latency are not clean performance controls.
- `ps` RSS is measured per Chromium process (also reported as process sum), with
  allocator retention, shared pages, renderer aging and host noise. It cannot
  attribute a difference to a particular asset owner; sums can double-count
  shared pages. Headless Chrome runs with GPU disabled.

`WorldAssets` is intentionally per runtime. Home and Work each admit their own
immutable image objects for common sprite URLs; renderer/simulation state and
abort/disposal ownership remain independent. The browser may already share URL
resource/decoded storage. A shared lease could remove duplicate wrappers and
possibly native surfaces, but image dimension sums are only an upper bound on
that saving. No native allocator/decoded-image attribution or physical-device
memory measurement has established that saving.

### Fresh production probes

Thirty synthetic-input mixed cycles passed on desktop and emulated mobile with
zero inactive draws and one Home/Work runtime. Desktop (1440×900, DPR 1) sampled
renderer RSS **331–413 MiB** at cycles 10–30; mobile (390×844, DPR 3) **392–430 MiB**.
These listener-instrumented runs are attribution probes, not clean before/after
performance benchmarks. Their post-GC heaps include weak records/stack strings
(desktop 8.27 → 9.61 MiB; mobile 8.17 → 9.40 MiB, cycles 10–30).

Both probes enumerate exactly two duplicated sprite URLs after optional scene
admission: Graphite atlas **35.4375 MiB** and bird flap **1.39046 MiB** per image.
Thus a lease could remove two wrappers and at most **36.83 MiB of duplicate
image-dimension accounting**, assuming completely separate native decode storage.
Actual native saving could be much smaller or zero. Desktop: 42 wrappers / 40
unique URLs, 139.6 MiB summed RGBA estimate; mobile: 40 / 38, 134.6 MiB. Work's
extra image owner is real; duplicate native storage is not established.

### Clean trusted-input desktop and real expiry

The final production run uses the default trusted input, **no listener probe**,
30 mixed cycles and a real 125-second idle interval. It passes all hard assertions,
including Work/Craft disposal, one Home residency, and rebuilding expired Work
without replaying its consumed entrance.

| Measurement | Cycling (samples 10 / 20 / 30) | After 125 s idle |
|---|---|---:|
| Post-GC JS heap (MiB) | 7.51 / 7.85 / 7.72 | 6.52 |
| Largest renderer RSS (MiB) | 366 / 272 / 281 | 188 |
| Blink listener counter | 347 / 348 / 347 | 329 |
| Sprite wrappers / unique URLs | 42 / 40 | 40 / 40 |
| Summed sprite RGBA estimate (MiB) | 139.6 | 102.8 |
| Nonzero detached Craft/scratch canvases | 12 + 1 | 0 |
| DOM nodes | 485 | 215 |

Inactive draws remain zero; steady requests are Home/Work 60–61/s and Craft 14/s.
Warm activation p50: Home 58 ms, Work 48 ms, Craft 189 ms (trusted press/dispatch
semantics differ from the historical DOM-click benchmark). No claims of faster
application rendering or lower native memory from the correctness patches are
made. There is no fresh untouched-`193debf` process-memory A/B; the before/after
proof for the fixes is deterministic regression failure/pass, while memory
measurements characterize the current production build and retention expiry.

### Retention/admission recommendation

Keep the shipped 10-minute Home and 2-minute Work/Craft windows for this fix.
The existing policy centralizes time budgets and eviction preference; it is not
an aggregate resident-memory cap. Craft's 8/16 MiB pool excludes active/near
runners and shared scratch; those are separate, viewport-bounded owners.
Summing image dimensions, JS heap and RSS into one admission number would be
incorrect and could double-count shared resources.

If physical mobile testing demonstrates pressure, first compare shorter
Work/Craft inactivity (for example 30–60 seconds) against the existing 120 seconds
using identical navigation/dwell/idle sequences. This reduces the duration of
overlap, not the peak during rapid cycling, and sacrifices revisit continuity.
Measure that tradeoff before changing it. Aggregate admission should first use
explicit owner estimates with Craft-first eviction; a native-memory cap cannot
be inferred from those estimates. Neither a new shared cache/lease framework nor
an aggregate admission framework is justified by the current evidence.

## Listener investigation

The pre-existing release report records approximately 227 additional Blink
`JSEventListeners` across 50 desktop cycles on both baseline and release.
Balanced JS add/remove counts alone do not identify native listener ownership.

The optional combined-soak probe now holds only weak target/callback references
and checks registration records against CDP's native `getEventListeners` inventory,
including capture identity, grouped by registration stack and target/type.
Removed/collected records are counted separately. This is investigation tooling,
not application code. Native-internal registrations and event-handler properties
are outside the JS registration wrapper; object `handleEvent` identity can also
differ from CDP's callback representation. A counter delta alone is not a leak
assertion or grounds to change a dependency.

A blank-page control (no framework) reported zero `JSEventListeners` before and
after 100 MediaQueryList add/remove cycles, 100 MediaQueryLists with no callbacks,
and 100 detached-element add/remove cycles, with two GCs between samples. Thus
ordinary removal/collection does not by itself reproduce the site counter growth.

### Native listener attribution

The 30-cycle desktop and mobile synthetic-click probes both report Blink
**353 → 394 → 443 → 487** (cycles 0/10/20/30), while the weak registration/native
intersection remains **329** at every sample. A second inventory enumerating
*all* live EventTargets (including property/legacy handlers) matches the Blink
counter. Its entire **+134** delta is `AudioBufferSourceNode:ended`, whose callback
source matches Howler's `unlock` closure in `node_modules/howler/dist/howler.js`.
AudioBufferSourceNode wrappers grow from 3 to 137. There is no corresponding
increase in framework/application addEventListener registrations.

Howler's unlock handler creates a silent buffer and installs `source.onended`;
only completion sets `_audioUnlocked` and removes its document gesture listeners.
The historical soak uses DOM `.click()`, which is synthetic and does not grant
browser user activation. This explains repeated unlock attempts in a suspended
audio context; it is not evidence against Framer Motion. The comparison with
trusted CDP input is recorded below. No Howler/library or application audio
behavior is changed here.

The trusted-input mobile comparison passed all 30 cycles. Full native listener
counts are **347 / 347 / 347 / 347**, and the grouped native inventories have
**zero differences** between cycle 0 and 30. Blink reports 347 / 347 / 348 / 347;
the single transient difference at cycle 20 is gone by the full inventory in that
sample. The tracked registration/native intersection is always 325 (the four
Howler unlock document listeners have been removed). AudioBufferSourceNode query
counts include the prototype; at cycles 0/10/30 only that prototype remains.
This supports a **synthetic-input/audio-activation artifact**, not persistent
application listener growth during actual input. No dependency change is warranted.

The combined soak now defaults to trusted CDP pointer clicks after a one-second
cold Dock entrance settle. `--synthetic-input` explicitly preserves the historical
control. History/back/forward and scenery controls remain unchanged, and every
existing lifecycle assertion still runs. This changes the input semantics of the
benchmark: trusted-input activation timing (including actual press dispatch and
Framer press behavior) must not be described as an application regression versus
the old instantaneous DOM-click samples.

Mobile trusted-input sampled renderer RSS **404 / 278 / 214 MiB** at cycles
10/20/30 while Work/Home image ownership remained resident and the duplicate image
estimates were unchanged. That variability further demonstrates why image wrapper
counts cannot predict RSS or establish savings from shared native image leases.
These diagnostic samples are not a controlled native-memory A/B test.

A separate discarded hypothesis was CDP callback-handle retention: this Chrome
returns source coordinates without handler RemoteObjects in the sampler's
`DOMDebugger.getEventListeners` responses. A blank-page callback control held
zero returned callback handles and reproduced no growth. No speculative callback
release workaround was added.

## Craft reduced motion

[Separate presentation proposal](../proposals/craft-reduced-motion.md), pending
review. No artwork presentation changed. First-frame freeze is insufficient;
representative static compositions need per-algorithm review and a bounded
poster/generation strategy, including arbitrary reseeds and preference changes.

## Validation and remaining limits

The release versions fail **11/11 new pool/scheduler regressions** (the original
10 cases pass). The fixed versions pass all 21 cases. The inherited-pipe fixture
fails on the release launcher and passes after the fix. Three actual-controller
regressions cover expired resume/park/destroy.

Initial `npm run check` and build hit sandbox loopback `EPERM`; reruns with local
process permissions passed. Dependencies installed with `npm ci`; no lockfile or
package changes. No assertion, approved fixture, sprite, manifest or integrity
hash was changed. Generated outputs remain ignored.

Physical iOS/Android, Safari/WebKit, native decoded-image sharing, native memory
pressure/OS eviction and audio remain unmeasured. Windows and Linux CI were not
run during local validation; Linux CI runs on the authorized main push. Current visual presentation,
welcome choreography and Work retention must remain subject to existing review
and release rules.

### Commands and run evidence

All artifacts are ignored beneath `.screenshots/world-preview/`; the directories
below identify exact runs without committing generated output.

| Command/check | Actual result |
|---|---|
| `npm ci` | Pass; 38 packages installed, no tracked dependency changes |
| `npm run check` (with local loopback permissions) | Pass, 247/247; typecheck included |
| `npm run build` (final controller code) | Pass; existing Browserslist age notice |
| `npm run test:browser -- --skip-build` | 6/6 pass, initial pool/scheduler build; `runs/2026-12-13T16-00-00-401Z`; watchdog false throughout |
| `LIFECYCLE_DIAGNOSTICS=1 npm run test:browser -- --skip-build --suite=production` | Dock, preview, mobile Craft and retention matrix pass; new combined probe fails due to missing script concatenation separator; original failure retained in `runs/2026-12-13T16-04-15-684Z` |
| Same command with `--only=performance-lifecycle-browser` after probe correction | Pass, 30 desktop cycles, 100 s; `runs/2026-12-13T16-07-59-033Z`; watchdog false |
| Focused `performance-lifecycle-browser ... hardening --mobile --diagnostics` | Pass, 30 emulated-mobile cycles; `hardening-mobile`; watchdog false |
| First `--trusted-input` mobile attempt | Fails route readiness: pointer hit-test ran during cold Dock entrance; `hardening-mobile-trusted`; no assertion weakened; one-second cold Dock settle added for this optional control |
| Settled trusted-input mobile control (`--mobile --diagnostics --trusted-input`) | Pass, 30 cycles; `hardening-mobile-trusted-settled`; zero inactive draws, one Home/Work runtime, native inventories unchanged; watchdog false |
| Final default-input `performance-lifecycle-browser ... hardening --idle` | Pass, 30 clean desktop cycles + real 125 s idle; `hardening-desktop-idle`; watchdog false |

No retries are automatic; failed runs remain recorded. The final-build production
checks plus corrected combined soak cover all five production-suite checks,
without describing the initial failed suite as a pass.

The explicit `--trusted-input` argument was used while introducing the control;
trusted input is now the default. The synthetic controls above predate that default
change and remain labeled `trustedInput: false` in their JSON.

Visual captures inspected: desktop Craft revisit (nonblank compositions, preserved
layout), trusted mobile alpine Home (approved actors and scenery), and final
post-expiry desktop Home. No new aesthetic decision was made. Final diff review
and `git diff --check` passed. No tracked generated output or dependency changes.

Handoff: the user reviewed the result and then authorized committing the changes,
merging into main and pushing to deploy. This handoff is committed with the scoped
implementation. Verify main CI and deployment after the push. Physical-device and
native-memory limitations remain as documented; no retention-policy change or
static Craft presentation is approved by this release.
The development server is restarted from this checkout after production validation;
review `/`, `/work` and `/craft`, including leave/return and resize. See the chat
handoff for its actual local URL (no machine-specific URL is saved as project state).

### Review follow-up: Work appeared to reload

The in-app tab at `localhost:3000` and a fresh tab at that address served an older
app without the retained Work boundary. The changed checkout's server was bound
to `127.0.0.1:3000`; the initial chat shorthand link used the wrong hostname.
Switched the review tab to the exact server address and verified Home → Work:
Work remains mounted/hidden and suspended while away, then resumes with the
established document, `entrance: released`, and no repeated reveal/climb.
No application change was needed. Always use the actual server URL for review.
