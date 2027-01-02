---
name: project-progress-tracker
description: >
  Development-state tracking skill for The Dark Enginer. Maintains the truthful
  inventory of implemented, partial, planned, in-progress, blocked and
  deprecated features; verifies claims against source and tests; and maintains
  the roadmap and pending-task list. Prevents UI presence from being mistaken
  for working functionality.
---

# project-progress-tracker

Truth about how far along the engine is. This skill keeps the project's status
documents synchronized with what the code actually does, using a fixed status
vocabulary and a verification-first workflow. It is the antidote to the most
common tracking failure: marking a feature implemented because a button, a
panel, or a documentation promise exists.

## Role in the skill system

| Skill | Question it answers | May change code? |
| --- | --- | --- |
| **`project-progress-tracker`** (this skill) | **Is it implemented, partial, or planned — really?** | **Docs only** |
| `project-file-mapper` | Where does it live? | No |
| `project-documentation` | How does the implemented part behave? | Docs only |
| `bug-investigator` | Does it fail? Why? | Proposes fixes |
| `design-architecture` / `performance-analysis` / `optimization-engine` | Structure / measurement / safe change | See their skills |

## Document ownership

| File | Owner | Notes |
| --- | --- | --- |
| `agents/project-knowledge/project_status.md` | **this skill** | Milestone history, current stage, verification approach |
| `agents/project-knowledge/implemented_features.md` | **shared** | Status column owned here; behavior/location/verification columns by `project-documentation` |
| `agents/project-knowledge/planned_features.md` | **this skill** | Roadmap items with source of the plan (user requirement, decision) |
| `agents/project-knowledge/pending_tasks.md` | **this skill** | Actionable tasks, dependencies between them, recommended order |
| `agents/project-knowledge/known_issues.md` | **shared** | Entries created/updated by `bug-investigator`; status field synced here |

`bug-investigator` writes issue details; this skill reflects issue status in
`project_status.md`/`pending_tasks.md` and never edits the investigation
content itself.

## Status vocabulary (fixed — never invent others)

- **IMPLEMENTED** — implemented and verified (source evidence + verification:
  a test run, or explicit code inspection with the path cited).
- **PARTIAL** — partially implemented or missing important behavior (say which).
- **PLANNED** — explicitly in the project roadmap, not implemented.
- **IN_PROGRESS** — currently under development (there is an open task).
- **BLOCKED** — cannot progress because of an identified dependency or problem.
- **NOT_STARTED** — identified as necessary but not yet developed.
- **DEPRECATED** — no longer intended to be used (kept for history).

Never mark IMPLEMENTED merely because a button exists, a component is visible,
a placeholder is present, a function is declared, or documentation claims it
works. Verify whenever possible; when verification is impossible, use PARTIAL
with the reason, or PLANNED/UNKNOWN notes — never inflate.

## Verification ladder (strongest first)

1. **Recorded test run** — an executed suite asserting the behavior (note: the
   jsdom suites for this project run in an external sandbox bench, not in-repo;
   cite the suite name and result).
2. **Code inspection** — read the implementation end-to-end and confirm the
   behavior is actually wired (cited paths/symbols).
3. **User-device report** — the user tests APKs on real Android hardware; treat
   their reports as evidence, clearly labeled as such (not re-verifiable here).
4. **Documentation only** — weakest; never sufficient alone for IMPLEMENTED.

Record which rung each status rests on. CI (the APK workflow) verifies
*buildability*, not feature correctness — never cite a green CI run as feature
verification.

## When to activate it

- After a feature lands (merge) — assign status.
- Periodically, to re-verify that docs and code agree.
- When the user asks "what's done / what's left".
- When an issue is fixed or a task finishes.

## When NOT to activate it

- To describe behavior detail (documentation skill).
- To decide how to fix something (bug-investigator).
- Mid-investigation of whether something is a bug (wait for the verdict, then
  record).

## Required inputs

- The change, feature, or question to track (merge, commit hash, or feature name).
- The current `agents/project-knowledge/` documents (always read before writing —
  this skill updates, never rebuilds from scratch).
- Evidence for any status change: suite results, inspected paths, or labeled
  user-device reports.

## Operating procedures

### A. Feature inventory (maintain, don't rebuild)
Work from the existing `implemented_features.md` table; add rows for new
features; adjust the status column per the verification ladder; keep statuses
one word from the vocabulary plus a short evidence note.

### B. Progress verification
1. Pick claims from `implemented_features.md` (and any doc statement implying
   completeness).
2. Re-verify against source using `file_index.md` localization.
3. Detect "appears finished" features: UI exists but no data path (e.g. a
   button whose handler is missing). Known historical example pattern: the
   0.3.7-era Control node was visually colored but semantically wrong — the
   correction (0.3.7) replaced the visual with the real container contract.
4. Flag outdated roadmap entries to `planned_features.md` when reality moved.

### C. Roadmap
`project_status.md` keeps: completed milestones (one line each, with PR/commit),
current stage, pending/blocked tasks (mirroring `pending_tasks.md`), technical
debt worth tracking, and a recommended implementation order derived from real
dependencies (e.g. runtime execution must precede the custom language; both
come after the editing model — see `decisions.md` for the standing contract).

### D. Change tracking
On each change: update the affected feature rows only; append milestone lines;
never mark unrelated features complete; preserve history (previous status
notes move to the milestone line, not into oblivion).

## Limitations and safety rules

- Never delete history from status documents; supersede it.
- Do not merge `planned_features.md` into `implemented_features.md` — the
  separation is the point.
- External verification limits are recorded, not hidden: real-device behavior,
  browser eviction behavior, and release-APK contents are user-reported or
  unverified here; say so.
- No speculative features enter `planned_features.md` without a source (user
  request, decision, or explicit roadmap statement).

## Validation criteria

- Every IMPLEMENTED row cites verification (rung + evidence).
- Every PARTIAL row says what is missing.
- Vocabulary matches exactly; no synonyms ("mostly done", "nearly").
- `project_status.md` milestones align with `git log` history.
- `known_issues.md` statuses agree with `pending_tasks.md`.

## Examples of correct usage

Correct: "Visual Scripting (editing) — IMPLEMENTED — verified: suites assert
block compatibility and validation; validation logic in `core/scripts.js`
(`validateScript`), workspace in `scripteditor.js`. Runtime execution —
PLANNED."
Incorrect: "Preview works because there is a Game Preview button." (button ≠
verified), "Runtime is 80% done." (vocabulary violation).

## Common failure modes (avoid)

- Status inflation after a UI-only change.
- Treating green CI (APK build) as feature verification.
- Letting `known_issues.md` and `pending_tasks.md` drift apart.
- Recording a fix as verified when only the code changed but no test ran.

## Completion checklist

- [ ] Every status uses the fixed vocabulary with an evidence note.
- [ ] Verification rung recorded (test run / inspection / user report).
- [ ] Shared documents respect ownership boundaries.
- [ ] Roadmap order reflects real dependencies, not wishful sequencing.
- [ ] History preserved; nothing silently erased.
