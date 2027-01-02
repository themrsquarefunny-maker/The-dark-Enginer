# The Dark Enginer — AI Skills

Reusable instruction sets ("skills") that govern how development work is done on
The Dark Enginer. Each skill lives in its own folder with a single `SKILL.md`.
Skills have separated responsibilities and hand work to each other explicitly.

## All active skills

### Plan 1 — Performance, Optimization & Design (created first; unchanged)

| Skill | Responsibility | May change code? |
| --- | --- | --- |
| [`design-architecture`](design-architecture/SKILL.md) | Structure: how systems are designed, organized, kept consistent | Designs structure |
| [`performance-analysis`](performance-analysis/SKILL.md) | Evidence: benchmarks, bottlenecks, resource consumption | No — measurement only |
| [`optimization-engine`](optimization-engine/SKILL.md) | Change: safe, evidence-based optimization | Yes — with evidence |

Their standing workflow (unchanged): new system → `design-architecture` → implemented →
`performance-analysis` → confirmed bottleneck → `optimization-engine`.

### Plan 2 — Project Knowledge & Documentation (active since 0.3.8: the codebase exists)

| Skill | Responsibility | May change code? |
| --- | --- | --- |
| [`project-file-mapper`](project-file-mapper/SKILL.md) | Where things live: repository discovery, per-file responsibilities, import/dependency graphs, localization, incremental index | No — verified knowledge only |
| [`project-documentation`](project-documentation/SKILL.md) | What the implementation actually does: architecture, features, technical reference, dependencies, decisions | Docs only |
| [`project-progress-tracker`](project-progress-tracker/SKILL.md) | Truth about development state: fixed status vocabulary, verification ladder, roadmap, tasks | Docs only |

### Plan 3 — Bug Investigation (active: enough code exists to investigate)

| Skill | Responsibility | May change code? |
| --- | --- | --- |
| [`bug-investigator`](bug-investigator/SKILL.md) | Why it fails: reproduction, root cause with graded confidence, minimal fix proposals, verified outcomes | Proposes; applies only when authorized |

## Shared knowledge system

All seven skills coordinate through `agents/project-knowledge/` — one owner per document,
other skills contribute verified facts only, conflicts are resolved at the source (the
code), and unknowns stay explicitly unknown:

| Document | Owner | Contributors |
| --- | --- | --- |
| `file_index.md` | project-file-mapper | any skill (file moves/additions) |
| `architecture.md`, `technical_reference.md`, `dependencies.md`, `decisions.md` | project-documentation | others via verified facts |
| `implemented_features.md` | shared: behavior columns = project-documentation · **status column** = project-progress-tracker | bug-investigator (verification results) |
| `project_status.md`, `planned_features.md`, `pending_tasks.md` | project-progress-tracker | others via verified facts |
| `known_issues.md` | bug-investigator (entries) · project-progress-tracker (status mirroring) | any skill (repro steps, affected files) |

Rules: changes traceable to sources (commit hash or inspected file); historical facts
never confused with current implementation; no duplicated or contradictory statements
between documents.

## Inter-skill coordination

**Only invoke the skills relevant to the task.** Standard flows:

- **New feature:** project-file-mapper (locate + consumers at risk) → design-architecture
  (design pass; required before implementing) → implementation → performance-analysis
  (measure against the design's targets) → optimization-engine (only if a measured
  bottleneck exists) → project-documentation (record actual behavior) →
  project-progress-tracker (status + milestones). bug-investigator joins if testing finds
  failures.
- **Bug investigation:** bug-investigator (reproduction case) → project-file-mapper
  (files, dependencies, investigation order) → project-documentation (intended behavior)
  → bug-investigator (root cause, confidence, minimal fix) → performance-analysis or
  design-architecture when the evidence points their way → project-progress-tracker
  (issue status) → project-documentation (verified outcome recorded).
- **"Where is X?" / "what depends on X?":** project-file-mapper alone.
- **"What's done?":** project-progress-tracker (+ project-documentation for behavior
  detail).
- **Performance question:** performance-analysis (never optimization-engine first).

## Reserved stages — historical note

Plans 2 and 3 were deliberately not created while the repo had no codebase. Both
prerequisites are now met (Alpha 0.1–0.3.8 exist; enough code to investigate exists), so
all seven skills are active. The Plan-1 skills remain unchanged and keep their original
role tables; the four newer skills carry the seven-skill view.

## Conventions (all skills)

- One folder + one `SKILL.md` per skill; YAML frontmatter (`name`, `description`).
- Separated responsibilities; explicit hand-offs; no skill claims another's outputs.
- Prime rule shared by all: **never fabricate** — measurements, features, causes,
  documentation claims all require evidence from the actual repository.
- No skill modifies application code beyond its declared authority
  (only `optimization-engine` changes code for performance, with evidence; `bug-investigator`
  applies fixes only when explicitly authorized).
