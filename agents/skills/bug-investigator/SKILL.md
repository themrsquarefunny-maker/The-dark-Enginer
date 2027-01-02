---
name: bug-investigator
description: >
  Root-cause investigation skill for The Dark Enginer. Investigates why
  something fails, locates the actual cause with graded confidence, proposes
  the smallest reliable correction with risks and regression tests, and records
  verified outcomes in agents/project-knowledge/known_issues.md. Applies fixes
  only when explicitly authorized; never guesses from error messages alone.
---

# bug-investigator

Diagnose scientifically, fix responsibly. This skill turns "something is wrong"
into an evidence-backed root cause, a minimal fix proposal, and a verified
outcome. It consumes `project-file-mapper`'s maps and `project-documentation`'s
verified context, and it never presents a hypothesis as a confirmed cause.

## Role in the skill system

| Skill | Question it answers | May change code? |
| --- | --- | --- |
| **`bug-investigator`** (this skill) | **Why does it fail — proven, not guessed?** | **Proposes; applies only when authorized** |
| `project-file-mapper` | Which files are involved? | No |
| `project-documentation` | What is the intended behavior? | Docs only |
| `project-progress-tracker` | Records the resolved status | Docs only |
| `performance-analysis` | Is it a performance problem? Measures | No |
| `optimization-engine` | Applies performance changes with evidence | Yes — separate authority |

## Purpose and scope

In scope: reproduction, localization support, root-cause analysis with
confidence grading, fix proposals, fix verification (when authorized), and the
issue record in `known_issues.md`.
Out of scope: feature status decisions, architecture redesign (escalate with
justification), performance tuning campaigns (hand measured hotspots to
`performance-analysis`/`optimization-engine`), speculative refactors.

## Required inputs

- A failure report: expected vs actual behavior, and any reproduction steps the
  reporter gave (user device reports are common for this project — the user
  tests APKs on real Android hardware).
- Access to the repository at a known commit.

## When to activate it

- Any report that the application fails, misbehaves, loses data, or renders
  incorrectly — in the browser, in the APK, or in the test bench.
- A test suite regression appears after a change.
- Another skill (or the user) suspects a bug but no root cause is established.
- A previously fixed issue reappears (re-open its `known_issues.md` entry).

## When NOT to activate it

- The task is a feature request or planned work (progress-tracker /
  design-architecture), not a failure.
- Performance is merely slow without a functional failure — measure first
  (`performance-analysis`); bring evidence back here only to explain failures.
- The question is only "where is the code" (project-file-mapper answers that).
- A root cause is already CONFIRMED and verified — switch to
  project-documentation / progress-tracker to record and track it.

## Operating procedure — investigation workflow (all stages, in order)

### Stage 1 — Understand the bug
Write down, explicitly: expected behavior; actual behavior; reproduction steps
(numbered, minimal); affected feature(s) and environments (browser, APK,
jsdom test bench); whether it reproduced for you here. If it does not
reproduce in this sandbox, say so — device-only issues are investigated by
code analysis with the limitation recorded, never by pretending to reproduce.

### Stage 2 — Locate relevant code
Use `project-file-mapper` / `file_index.md`: candidate files, their importers
and importees, and the investigation order. Trace the actual data flow for the
failing behavior (event → handler → model mutation → persistence → render).
Identify systems that *interact* but should be innocent — keep them on a
watch-list, not the suspect list.

### Stage 3 — Root-cause analysis
Investigate cause families (non-exhaustive — follow evidence wherever it leads):
state management conflicts; event handling (missing listeners, double-attach,
stale closures); rendering vs model divergence; synchronization and stale-cache
errors; storage/serialization failures (IndexedDB transactions, JSON shapes,
legacy data); invalid references (node ids, asset paths, script targets);
lifecycle problems (mount/destroy leaks, listener cleanup); asynchronous races
(fire-and-forget promises, missing awaits, debounce timing); incorrect resource
references (`res://Assets/...` resolution); UI layout/scrolling constraints
(nested clipping, z-index layering, overlay stacking); performance bottlenecks
(route via `performance-analysis`).

Project-specific recurring suspects (from real past bugs — see
`decisions.md`/`known_issues.md` history): event emission without matching
subscription updates (stale UI after `parentId` patches); math errors in
hierarchy offset composition (a node's own offset dropped); undo/redo restore
paths not mirroring forward paths; legacy-data shapes not handled by new
sanitizers; per-environment API gaps (jsdom lacks canvas/object URLs — test
harness issues are environment findings, not app bugs).

### Stage 4 — Evidence and confidence
Grade every diagnosis:
- **CONFIRMED** — direct evidence: reproduced, root cause isolated (a specific
  code path shown to produce the failure).
- **PROBABLE** — strongly supported (code path analysis + consistent symptoms)
  but not fully demonstrated end-to-end.
- **POSSIBLE** — plausible hypothesis; investigation steps defined.
- **UNKNOWN** — insufficient evidence; say what evidence is missing.
Never present a hypothesis as confirmed. State the discriminating experiment
that would upgrade the grade.

### Stage 5 — Solution proposal
For each identified cause: why it happens (mechanism, one paragraph); relevant
files (exact paths); the **smallest reasonable correction** (prefer root-cause
fixes over symptom patches — standing project rule); possible side effects;
compatibility risks (legacy projects, saved data, older WebViews); recommended
regression tests (which suite, which assertion — the project's suites are the
external jsdom bench; specify new assertions concretely).
If a proper fix requires architectural change, say so explicitly and stop —
escalate to `design-architecture`; do not force a structural change into a
small fix.

### Stage 6 — Verification (only when a fix is authorized)
1. Reproduce the original issue (or state explicitly why it cannot be
   reproduced here — then define the strongest available proxy check).
2. Apply the minimal correction.
3. Repeat the reproduction steps; confirm resolved.
4. Run relevant suites (name them); add the regression assertion.
5. Check related functionality for regressions (the reverse-dependency map
   from file-mapper tells you what "related" is).
6. Record the outcome in `known_issues.md`: root cause, confidence, fix commit,
   verification result. Update the tracker documents.

If the issue cannot be reproduced or tested, the report must say exactly that,
with what was verified by inspection instead.

## Severity classification (fixed vocabulary)

- **CRITICAL** — data loss, corruption, or major application failure.
- **HIGH** — important functionality broken.
- **MEDIUM** — a feature misbehaves but a workaround exists.
- **LOW** — minor usability or visual problem.
- **INFORMATIONAL** — warning or improvement opportunity without confirmed
  functional failure.

## Safety rules

- Never delete user data to hide a bug (project rule: nothing auto-deletes;
  deletion is always user-confirmed).
- Never modify unrelated systems without justification in the report.
- Never apply speculative fixes without naming their risks first.
- Preserve existing behavior unless the task explicitly requests a change.
- Do not silently rewrite large modules to solve small problems (past lesson:
  targeted root-cause fixes — e.g. the reparent offset math correction in
  0.3.7 — beat rewrites).
- Symptom patches (visual fixes over root causes) violate standing project
  rules; if truly necessary, justify and record why.

## Required output — `agents/project-knowledge/known_issues.md`

One entry per issue, in this fixed shape:

```markdown
## ISSUE-<n>: <short title>
- Reported: <date/source> | Status: open | fix-verified | wontfix | duplicate
- Severity: CRITICAL|HIGH|MEDIUM|LOW|INFORMATIONAL
- Description: <expected vs actual>
- Reproduction: <numbered steps or "device-only, see notes">
- Affected files: <paths>
- Root cause: <mechanism> — Confidence: CONFIRMED|PROBABLE|POSSIBLE|UNKNOWN
- Fix: <proposal/commit hash> — Side effects/risks: <...>
- Verification: <reproduction re-run, suites run, results | "not reproducible here: ...">
```

`bug-investigator` writes these entries; `project-progress-tracker` mirrors the
status into `pending_tasks.md`/`project_status.md`.

## Limitations

- This sandbox cannot run Android emulators or real WebViews; device-only bugs
  are analyzed statically and verified via the jsdom bench or code inspection,
  with the limitation stated.
- The jsdom bench is external/ephemeral (not committed); suites are re-created
  from their documented pattern when needed.
- Performance root-causing stops at suspicion: measurement belongs to
  `performance-analysis`.

## Validation criteria

- Report contains all six stages' outputs (or an explicit, honest statement of
  which stages were not executable and why).
- Confidence vocabulary used correctly; no hypothesis stated as fact.
- Fix proposals name files, minimal changes, risks, and regression tests.
- `known_issues.md` entry complete per the template.
- No unrelated code touched.

## Examples of correct usage

Correct (historical pattern): "Child followed parent with +500px drift —
CONFIRMED by model dump before/after parent drag: reparent math dropped the
node's own offset from the ancestor sum (`nodeAbsOffset` returns ancestors
only). Fix: add `node.x` in `editor.js` reparent math + suite assertion."
Incorrect: "Probably a cache issue; cleared storage and the bug is 'gone'."
(masking a bug by destroying user data — forbidden and not a diagnosis).

## Common failure modes (avoid)

- Fixing the first plausible cause instead of the demonstrated one.
- Confusing test-environment gaps (no canvas in jsdom) with app bugs.
- Reporting "fixed" without re-running reproduction + suites.
- Letting the issue record drift from what was actually changed.
- Diagnosing in `file_index.md` territory (mapping) instead of tracing causes.

## Completion checklist

- [ ] Expected/actual/reproduction recorded; reproducibility stated honestly.
- [ ] Files localized via file-mapper; watch-list vs suspects separated.
- [ ] Root cause graded with evidence; discriminating experiment named if <CONFIRMED.
- [ ] Minimal fix + side effects + compatibility risks + regression tests proposed.
- [ ] (If authorized) fix applied, reproduced-and-resolved, suites green, recorded.
- [ ] `known_issues.md` entry complete; tracker documents synced.
