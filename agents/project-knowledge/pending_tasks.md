# Pending Tasks

> **Owner:** `project-progress-tracker`. Order reflects real dependencies. A task here is
> actionable work, not a roadmap vision (roadmap lives in `planned_features.md`).

## Awaiting user action

| # | Task | Type | Depends on | Notes |
| --- | --- | --- | --- | --- |
| U1 | Install `TheDarkEnginer-alpha-0.3.8-debug-apk` (CI run for `c977daf`, 3.5 MB) on a real device and report behavior — storage across app restarts, autosave chip, assets, script editing | verification | — | Standing workflow; device reports are accepted evidence (labeled as user-tested) |
| U2 | Decide whether the jsdom verification bench should be committed into the repo (adds devDependencies: esbuild, jsdom, fake-indexeddb) or stay external | decision | — | Blocks ISSUE-004 resolution; repo has a zero-dependency convention, so this is explicitly the user's call |

## Open work items (verified, not started)

| # | Task | Type | Depends on | Notes |
| --- | --- | --- | --- | --- |
| W1 | Design pass for the runtime-execution architecture (how the block/expression model becomes an evaluation runtime; what @atload honoring means concretely) | design (design-architecture skill) | — | Prerequisite for every runtime item in `planned_features.md`; nothing may be implemented before the design pass (Plan-1 rule: design before code) |
| W2 | Collapse duplicate imports in `scripteditor.js` and `settings.js` | cleanup | edit those files for another reason (don't touch files solely for this) | ISSUE-003 |
| W3 | Verify folder mirroring on a desktop browser (Chrome/Edge): pick folder, save, inspect written project.json + Assets/ | verification | U-adjacent; sandbox cannot do it | ISSUE-006 |
| W4 | Keep `file_index.md` header in sync after each merge (project-file-mapper incremental rules) | maintenance | every commit | Standing rule |

## Completed milestones (see `project_status.md` for the full list)

Alpha 0.1 → 0.2 → 0.3 → 0.3.5 → 0.3.6 → 0.3.7 → 0.3.8 all merged to `main`
(PRs #2–#7). No partially-finished work is sitting on the branch — the working tree is
clean after each alpha by policy.
