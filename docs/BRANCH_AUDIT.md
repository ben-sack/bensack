# Branch and worktree audit — 2026-12-11

This is a dated inventory after the approved readiness merge, not a live task
tracker. Main includes PR #3 (`15e6d1d`), validated with green Linux CI run 39:
156 tests, production build, Home/Work/live-home browser checks. macOS production
and focused coastal/alpine/audio checks also passed. No deferred product work
was promoted during cleanup.

## Retired safely

The following local branches were ancestors of main and were deleted with normal
merged-branch checks:

- `codex/agentic-readiness`
- `codex/coastal-bird-fix`
- `codex/compact-dock`
- `codex/graphite-optimization`
- `codex/light-world-artwork`
- `codex/rock-stall-fix`
- `codex/rock-traversal`
- `codex/temporary-light-mode`
- `codex/world-preview`

`codex/living-engine-v2` was also retired: its patch is already squash-merged via
PR #2, even though the original commit is not an ancestor of main. The original
commit is preserved locally at `archive/living-engine-v2-2026-12-11` (`289850f`).

The merged remote `codex/agentic-readiness` and `codex/living-engine-v2` branches
were deleted atomically with exact-SHA leases, so parallel new commits would have
prevented deletion. Remote main and the open hero prototype PR were preserved.

The inactive coastal-bird-fix and rock-stall-fix worktrees were removed only after
checking they had no source changes or active processes. Their only untracked
entries were dependency symlinks. Review captures were copied and byte-verified
under the original checkout's ignored
`.screenshots/world-preview/branch-cleanup-2026-12-11/` directory before removal.

## Kept for follow-up or active use

| Ref/worktree | Reason |
|---|---|
| `main` | Updated to the approved merge; clean main checkout is the readiness worktree |
| `codex/my-story` (`896e2b9`) | Unique deferred storytelling controller, choreography, captions, UI and tests; unchanged |
| `codex/deferred-craft-document-world` | Newly preserved Craft page mount and dedicated harness, copied byte-for-byte from the original workspace; current main readiness infrastructure included without promoting the prototype |
| `prototype` (`bfd8f55`) | Unique historical ASCII prototype and validation material; unchanged |
| `origin/prototype/hero-wave-1` (`d19dffd`) | Four unique commits and open PR #1; unchanged |
| `codex/supported-descent-v0281` | Original checkout is still dirty and in use; no reset, stash, overwrite or file deletion performed |
| `codex/enable-live-living-v2` | Fully merged source, but its review server is still running; worktree retained |
| `codex/homepage-traversal-release` | Fully merged source, but its review server is still running; worktree retained |
| Managed detached worktree `d2fc` | Appeared during the sweep with active Dock/entrance work: four modified files and two new modules at observation time; left untouched |

The Craft follow-up contains `pages/craft/index.tsx`,
`scripts/craft-world-browser.mjs` and `docs/CRAFT_DEFERRED.md`. It is **unshipped and
not approved for merge**. Its legacy focused harness still needs migration to
the portable CDP helper and fresh visual/performance/geometry checks.

Existing deferred branches were not rebased, renamed or published. Craft is a
new local preservation branch, not a production feature. The parallel Dock work
is active and may change after this snapshot; do not treat its detached HEAD as
an abandoned worktree or its uncommitted files as disposable.

## Original uncommitted workspace

All 78 modified/untracked files were preserved exactly in a **local-only** Git
snapshot tagged `archive/workspace-2026-12-11` (`e11c686`), based on `33d2218`.
Its file bytes were checked against the original workspace after cleanup; the
normal index and working files remain unchanged. Ignored local environment files,
dependencies and build output stayed in place and were not included in Git.

Compared with the merged readiness main:

- 30 files match main exactly.
- 29 ` 2.*` artwork/manifest files are byte-identical copies of their canonical
  siblings; retained rather than silently deleting user files.
- 19 differ or are local-only. Two are the deferred Craft page/harness. The rest
  are older integration, release-note and pre-portability script copies; they must
  not be blindly reapplied over main. Earlier comparison to pre-readiness main
  found 38 exact matches and 11 differences, explaining the changed counts.

To inspect preserved content without changing a checkout:

```sh
git show archive/workspace-2026-12-11:pages/craft/index.tsx
git show codex/deferred-craft-document-world:docs/CRAFT_DEFERRED.md
git log main..codex/my-story --oneline
git worktree list
git status --short
```

Preservation tags, the story/ASCII branches and the new Craft branch are local;
they are not a claim of remote backup. Do not reset the original checkout or clean
the active detached worktree based on this report. A future checkout consolidation
must inspect current state again and preserve any newer parallel work first.
