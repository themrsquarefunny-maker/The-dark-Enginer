# The Dark Enginer — AI Skills

Reusable instruction sets ("skills") that govern how development work is done on
The Dark Enginer. Each skill lives in its own folder with a single `SKILL.md`.
Skills have separated responsibilities and hand work to each other explicitly.

## Active skills (Plan 1 — Performance, Optimization & Design)

| Skill | Responsibility | May change code? |
| --- | --- | --- |
| [`design-architecture`](design-architecture/SKILL.md) | Structure: how systems are designed, organized, kept consistent | Designs structure |
| [`performance-analysis`](performance-analysis/SKILL.md) | Evidence: benchmarks, bottlenecks, resource consumption | No — measurement only |
| [`optimization-engine`](optimization-engine/SKILL.md) | Change: safe, evidence-based optimization | Yes — with evidence |

Standard workflow between them:

1. New system → `design-architecture` (design pass, boundaries, performance targets).
2. System implemented → `performance-analysis` (measure against the targets).
3. Confirmed bottleneck → `optimization-engine` (safe change, verified, recorded).

The engine has no codebase yet: Plan 1 skills define standards and workflows for
future development. No skill may fabricate measurements, benchmarks, or systems
that do not exist.

## Reserved future stages — DO NOT CREATE YET

The skills below are planned but deliberately not created. Their folders and
files must not exist until their prerequisites are met. Create each in its own
stage, following the same conventions as Plan 1 (one folder, one `SKILL.md`,
separated responsibilities).

**Plan 2 — Project Knowledge & Documentation** — prerequisite: an actual codebase.
- `project-file-mapper` — full file/folder index, responsibilities, relationships.
- `project-documentation` — accurate technical docs of implemented systems and
  architectural decisions.
- `project-progress-tracker` — implemented vs. planned features, pending tasks,
  development progress.

**Plan 3 — Bug Investigation** — prerequisite: enough application code to investigate.
- `bug-investigator` — root-cause analysis, execution-path tracing, confirmed
  causes vs. hypotheses, minimal safe fixes.
