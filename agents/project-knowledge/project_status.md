# Project Status

> **Owner:** `project-progress-tracker`. Verified against commit `c977daf` (Alpha 0.3.8),
> merged to `main` via PR #7 (merge commit `9ee6ecc`).

## Current stage

**Alpha 0.3.8** is the current main: an editing interface (no runtime) with IndexedDB
storage, content-deduplicated assets, 5-minute autosave, typed variables with @see/@atload
annotations, an assets browser, preload()/load() blocks, conditions/operations/node-op
blocks, and @see integration into the node Properties inspector. The branch
`arena/dd97ed08-the-dark-enginer` is this session's working branch.

## Milestones (all merged to main)

| Milestone | PR | Delivered (verified) |
| --- | --- | --- |
| Skills Plan 1 | #1 | performance-analysis, optimization-engine, design-architecture |
| Alpha 0.1 | #2 | Menu, library, first editor, persistence, APK CI with boot-error shim |
| Alpha 0.2 | #3/#4 | Editor layout (navbar/toolbar/panel/viewport), tools, Game Preview, settings |
| Alpha 0.3 | #5 (part) | Visual scripting (editing-only), block library, canvas pan dead-zone fix |
| Alpha 0.3.5 | #5 (part) | Script assignment via Properties, Extend auto-type, full-screen Add-Block library, per-type properties, duplicate-id remap fixes |
| Alpha 0.3.6 | #5 | Full-screen script editor overlay, single scroll container, Escape layering |
| Alpha 0.3.7 | #6 | Control container correction (hierarchy, invisible container, no colors, delete-reattach) |
| Alpha 0.3.8 | #7 | IndexedDB storage + migration, autosave + status chip, assets browser, typed variables, @see/@atload, preload/load, new blocks, Script Variables inspector |
| Skills Plans 2+3 | this branch | project-file-mapper, project-documentation, project-progress-tracker, bug-investigator + shared knowledge system |

## Verification approach (honest)

1. **External jsdom bench** (8 suites, not committed — see ISSUE-004): boot, editor,
   0.3.6 computed styles, 0.3.5 workflow, 0.3.7 hierarchy, storage/migration,
   variables/assets, autosave real-time timing. All passing at `c977daf`.
2. **CI** (`build.yml`): buildability only (APK assembles; bundle passes chrome58 target).
   Green for every pushed commit, including `c977daf`.
3. **User device testing**: real-device behavior is user-reported (accepted evidence,
   labeled). The 0.3.8 APK awaits the user's device pass (task U1).

## Technical debt (tracked, non-blocking)

- Duplicate imports in `scripteditor.js`, `settings.js` (ISSUE-003).
- External bench not in repo (ISSUE-004, decision U2).
- `projects` store documents do not carry scripts (by design — separate store), which
  means folder-mirror JSON and IDB documents are two shapes to keep aligned if export
  grows (noted in architecture §4).

## Not started (roadmap, deliberately)

Runtime execution, custom language, @atload runtime honoring, anchors/offsets — see
`planned_features.md`. Design pass W1 is the gating task.
