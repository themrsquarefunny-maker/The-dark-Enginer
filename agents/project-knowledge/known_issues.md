# Known Issues

> **Shared ownership:** entries written by `bug-investigator` (template below);
> status mirrored into `pending_tasks.md` / `project_status.md` by `project-progress-tracker`.
> Vocabulary: severity CRITICAL|HIGH|MEDIUM|LOW|INFORMATIONAL; confidence
> CONFIRMED|PROBABLE|POSSIBLE|UNKNOWN. Verified against commit `c977daf` (Alpha 0.3.8).

## Open issues

No open, reproducible application bugs are recorded at this commit. The eight jsdom
suites documented in `project_status.md` pass on the production bundle. Items below are
open **limitations, verification gaps and debt** — not confirmed functional failures.

## ISSUE-006: Folder mirroring unverified on real devices
- Reported: 0.3.8 development | Status: open
- Severity: INFORMATIONAL
- Description: `mirrorProjectToFolder` writes project.json + Assets/ through the File
  System Access API. This sandbox cannot exercise real OS folder permissions; Android
  WebView lacks the API entirely (honest fallback implemented).
- Reproduction: pick a folder in Settings → Storage (desktop Chrome/Edge), save a project.
- Affected files: `src/core/storage.js`, `src/apps/settings.js`
- Root cause: not a defect — verification gap. — Confidence: UNKNOWN (device behavior)
- Fix: none needed yet. Verification: requires real-browser or device test; recorded as
  the standing limitation the UI already communicates.

## ISSUE-005: On-device APK behavior is user-reported only
- Reported: standing since 0.1 | Status: open
- Severity: INFORMATIONAL
- Description: this sandbox cannot run emulators or Android System WebView; the user
  tests APKs on real hardware. Device-only reports cannot be re-verified here.
- Reproduction: n/a (environment limitation).
- Affected files: n/a
- Root cause: environment boundary. — Confidence: UNKNOWN for any device-only claim.
- Process rule: device reports are accepted as evidence and labeled as such
  (see progress-tracker verification ladder).

## ISSUE-004: External test bench is not committed
- Reported: 0.3.8 development | Status: open
- Severity: INFORMATIONAL
- Description: the eight jsdom suites that verify the project run in an external,
  ephemeral sandbox workspace (`/tmp`-style), recreated per session from a documented
  pattern (esbuild bundle + jsdom + fake-indexeddb + production CSS injection). The repo
  stays dependency-free by design, so nothing in-repo re-runs them automatically.
- Reproduction: see `dependencies.md` §"Verification bench".
- Affected files: none in repo (that is the issue)
- Root cause: deliberate dependency-free repo policy. — Confidence: CONFIRMED
- Fix: candidate decision — commit a minimal `tests/` bench (adds devDependencies) or
  keep external. Requires user decision; do not add dependencies unilaterally.

## ISSUE-003: Duplicate imports (code health)
- Reported: 0.3.8 file-mapper scan | Status: open
- Severity: INFORMATIONAL
- Description: `scripteditor.js` imports `core/scripts.js` twice; `settings.js` imports
  `core/storage.js` and `ui/dom.js` twice. Harmless (bundlers dedupe; ESM dedupes), but
  noisy for anyone editing import blocks.
- Affected files: `src/apps/editor/scripteditor.js`, `src/apps/settings.js`
- Root cause: incremental edits across alphas. — Confidence: CONFIRMED
- Fix (proposed, not authorized): collapse duplicates in a touch-only commit when those
  files are edited next; do not modify files solely for this.

---

## Resolved issues (history — kept for pattern knowledge; do not re-open)

## ISSUE-R01: Reparenting jumped the node on the canvas (0.3.7)
- Status: fix-verified (commit `b0bd089`)
- Severity: HIGH | Confidence: CONFIRMED
- Root cause: reparent math used `nodeAbsOffset` (ancestor offsets only) as if it were
  the node's absolute position — the node's own x/y was dropped from the sum.
- Fix: `editor.js` reparent math adds the node's own offset: newX = node.x + oldOff.ax −
  (newParent absolute). Regression: hierarchy-test asserts model x/y unchanged under
  "Move under". Lesson: `nodeAbsOffset` ≠ absolute position; it excludes the node itself.

## ISSUE-R02: Hierarchy tree went stale after reparent (0.3.7)
- Status: fix-verified (commit `b0bd089`)
- Severity: MEDIUM | Confidence: CONFIRMED
- Root cause: nodepanel's `np:changed` handler treated a `parentId` patch as a plain
  update (renamed the row text only) — indentation/order never refreshed.
- Fix: `parentId`-containing patches trigger `renderList` + `syncSelectionNodes` +
  `renderInspector`. Lesson: tree-shape patches must rebuild shape-dependent UI.

## ISSUE-R03: "Storage is full" on saves/imports (0.3.7 and earlier)
- Status: fix-verified (commit `c977daf`)
- Severity: CRITICAL (data-continuity) | Confidence: CONFIRMED
- Root cause: whole projects serialized (with base64 images) into ~5 MB localStorage per
  save; large images consumed the quota; never device storage loss.
- Fix: IndexedDB architecture with separated stores + content-addressed dedupe + one-time
  reversible migration. Regression: storage-test (legacy preservation, dedupe, atomicity).

## ISSUE-R04: Migrated projects lost their name (0.3.8, caught pre-merge)
- Status: fix-verified (included in `c977daf`)
- Severity: HIGH | Confidence: CONFIRMED
- Root cause: `migrateLegacy` wrote `projects` documents without name/createdAt/
  updatedAt/settings; `assemble` then fell back to 'Project'.
- Fix: migration writes the full document shape. Caught by alpha35-test reopen flow.
  Lesson: store documents must mirror `assemble`'s expectations exactly.

## ISSUE-R05: Deleting a duplicated project left orphan asset rows (0.3.8)
- Status: fix-verified (included in `c977daf`)
- Severity: MEDIUM | Confidence: CONFIRMED
- Root cause: `deleteProject` removed only asset rows whose hashes were unreferenced
  anywhere — per-project rows of the deleted project survived.
- Fix: the project's asset rows always go; only shared *blobs* are conditionally kept.
  Caught by storage-test. Lesson: row ownership vs blob sharing are different lifetimes.

## ISSUE-R06: preload/load Browse button missing (0.3.8)
- Status: fix-verified (included in `c977daf`)
- Severity: LOW | Confidence: CONFIRMED
- Root cause: `resAssignEl` created the browse button but never appended it.
- Fix: appended to the block declaration row. Caught by variables-test.

## ISSUE-R07: Untyped `var` block crashed validation paths (0.3.8)
- Status: fix-verified (included in `c977daf`)
- Severity: LOW | Confidence: CONFIRMED
- Root cause: validation read `b.vtype` directly; raw/legacy blocks without `vtype`
  produced 'Unknown variable type' instead of inferring.
- Fix: validation infers via `inferVarType`; fresh typed blocks get neutral defaults.
  Lesson: every persisted shape has legacy variants — handle them at read time.
