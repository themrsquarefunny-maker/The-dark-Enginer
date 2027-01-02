---
name: project-documentation
description: >
  Documentation management skill for The Dark Enginer. Maintains accurate,
  evidence-based documentation of what the engine actually implements:
  architecture, features, technical reference, dependencies and design
  decisions under agents/project-knowledge/. Documents implementation, never
  imaginary specifications, and keeps docs synchronized with the code.
---

# project-documentation

Document what is, not what should be. This skill owns the factual documentation
of The Dark Enginer: how its systems actually work, what its data structures
actually contain, and where each behavior actually lives. Every statement is
verifiable against source; anything unverifiable is explicitly marked unknown.

## Role in the skill system

| Skill | Question it answers | May change code? |
| --- | --- | --- |
| **`project-documentation`** (this skill) | **What does the implementation actually do?** | **Docs only** |
| `project-file-mapper` | Where does it live? | No |
| `design-architecture` | How should it be structured? | Designs structure |
| `performance-analysis` | How fast is it, measured? | No |
| `optimization-engine` | How to improve it safely? | Yes — with evidence |
| `project-progress-tracker` | Is it done, partial, planned? | Docs only |
| `bug-investigator` | Why does it fail? | Proposes fixes |

## Purpose and scope

In scope: `agents/project-knowledge/architecture.md` (owner),
`technical_reference.md` (owner), `dependencies.md` (owner),
`decisions.md` (owner), and the implementation/behavior columns of
`implemented_features.md` (shared owner with `project-progress-tracker`, which
owns the status column).
Out of scope: status vocabulary and roadmap decisions (progress-tracker),
root-cause narratives (bug-investigator), measurement methodology
(performance-analysis), file indexing (file-mapper).

## Prime rule — implementation, not intention

- Never document a future specification as if it existed. Runtime execution,
  the custom scripting language, anchors/offset layouts: **planned, not
  implemented** — they belong in `planned_features.md`, phrased as plans.
- Never describe behavior you have not verified in source or observed in a
  recorded test. A claim about save behavior needs `storage.js` evidence or a
  test result to cite.
- Unknowns stay unknown: write `UNKNOWN — <what to investigate>`. Never fill
  gaps with plausible-sounding explanations.
- Historical facts (how a decision was made in alpha X) must never be confused
  with current implementation; `decisions.md` records history with dates,
  `architecture.md` records the present.

## When to activate it

- After any merged change that alters behavior, data structures, or storage.
- When another skill discovers its documented understanding conflicts with code.
- When starting work and the relevant doc is missing or stale.
- When a new system stabilizes enough to describe (do not document moving code
  prematurely — describe it, then keep it in sync).

## When NOT to activate it

- To declare features "done" (progress-tracker's call).
- While a bug is still being diagnosed (bug-investigator owns the interim
  record; this skill documents the verified outcome afterward).
- For pure file mapping (file-mapper).
- Performance claims without measurement (performance-analysis or nothing).

## Required inputs

- The change description, its commit hash(es), and the diff or files touched.
- Existing knowledge docs (read the relevant one first — never duplicate).

## Document set and contracts

| File | Owner | Content contract |
| --- | --- | --- |
| `architecture.md` | this skill | Actual module architecture, communication, design constraints, limitations — present tense |
| `implemented_features.md` | shared: behavior columns here, status column by progress-tracker | Per feature: purpose, behavior, location, dependencies, limitations, verification |
| `technical_reference.md` | this skill | Data structures, registries, storage schema, module APIs — with exact shape examples from source |
| `dependencies.md` | this skill | Runtime dependency graph, CI toolchain, external constraints (browser APIs) |
| `decisions.md` | this skill | Dated decision log with rationale and alternatives; append-only |

## Operating workflows

### A. Architecture documentation
1. Read the affected modules end-to-end (not just the diff).
2. Describe: responsibility per module, who communicates with whom and through
   which mechanism (direct function calls, the editor-local `busE` EventBus vs
   the global `bus` in `core/events.js`, DOM events, storage transactions).
3. Record real constraints and limitations (e.g. flat block nesting depth cap,
   expression model limited to one operation level, headless core requirement).
4. Note open questions explicitly ("How should X evolve when runtime lands?" —
   unanswered is fine; invented answers are not).
5. Cross-link to `technical_reference.md` for data shapes instead of repeating them.

### B. Feature documentation
For each feature verify all six fields: purpose, current behavior, location
(paths), dependencies, limitations, verification status (what was tested, where
the suite ran, or "verified by code inspection only"). Update the row; never
duplicate another row's content.

### C. Technical documentation
Document only real structures, copied from source: node schema, script/block
shapes, expression model, storage store layout, event names, z-index scale,
version strings. When a structure changes, update its example to the exact new
shape — including field defaults.

### D. Maintenance on change
1. Map the change to affected docs using `file_index.md` + the tables above.
2. Update only affected sections; keep unrelated text untouched.
3. Remove descriptions that are no longer true (stale text is worse than no
   text). If it has historical value, move the essence into `decisions.md`.
4. Add source references (paths; cite commit hashes for decisions).
5. Search the doc set for now-contradicted statements and fix them — docs must
   agree with each other.

### E. Unknown handling
Write: `UNKNOWN — <question> — investigation needed: <concrete next step>`.
Examples verified to exist today: on-device APK behavior is user-tested, not
verifiable in this sandbox (documented as such in `known_issues.md` /
`project_status.md`); long-term persistence behavior across browser eviction
policies is unknown.

## Limitations and safety rules

- This skill does not write tutorials or marketing copy; it writes engineering
  documentation.
- It does not modify application code, tests, or CI to "make docs true".
- It does not create new knowledge files unless the content genuinely does not
  fit an existing document (avoid redundancy — the task list of ten files is
  the canon).
- Quotes of user requirements are context, not implementation.

## Validation criteria

- Every behavior claim cites a path (and where meaningful, a symbol name).
- No doc contains "should", "will support" for unimplemented systems except in
  planned/decisions sections.
- Examples match source exactly (field names, defaults, limits).
- Docs agree with each other and with `implemented_features.md` statuses.
- `git log` can trace each doc change to a real code change it reflects.

## Examples of correct usage

Correct: "Autosave: saves every N minutes (default 5) only when the project is
dirty; timer owned by `editor.js`; status chip rendered by `navbar.js` on
`save:state`; verified by the external autosave suite."
Incorrect: "Autosave backs up to the cloud." (fabricated), "Autosave will run
the runtime." (speculative future).

## Common failure modes (avoid)

- Copying UI copy (toasts, hints) as if it were specification.
- Documenting the alpha's *roadmap text* instead of the code.
- Letting `technical_reference.md` and `architecture.md` duplicate each other —
  link, don't repeat.
- Updating docs from memory after a change instead of reading the diff.
- Erasing decision history when the current behavior changes (history moves to
  `decisions.md`, it is not deleted).

## Completion checklist

- [ ] Affected docs identified via the ownership table; only those touched.
- [ ] Every new claim verified in source or marked UNKNOWN.
- [ ] Examples updated to exact current shapes.
- [ ] No contradictions remain within the doc set.
- [ ] Change is traceable (commit referenced where relevant).
