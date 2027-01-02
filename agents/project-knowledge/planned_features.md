# Planned Features

> **Owner:** `project-progress-tracker`. Every entry cites the source of the plan
> (user requirement, recorded decision, or design document). Nothing here is implemented;
> do not move an item to `implemented_features.md` without the verification ladder.

## From the standing project contract (recorded decisions)

| Item | Status | Source | Notes / dependencies |
| --- | --- | --- | --- |
| Visual-script **runtime execution** | PLANNED | Decisions 0.3.5 ("editing only; runtime in a future alpha"), repeated in every alpha's UI copy | Depends on: block model (exists), expression model (exists, 1-op-level boundary), node model. Not started. |
| **Custom programming language** ("the future native scripting language") | PLANNED | README; design-architecture "anticipated system map" (`language-runtime`) | Must target the same graph/evaluation runtime as visual scripting (design rule). Blocked by runtime execution existing first. |
| **@atload runtime honoring** (initialize at node ready, declaration order) | PLANNED | 0.3.8 requirement; annotation data model implemented, execution is not | Requires runtime initialization lifecycle. Data model + UI exist today. |
| **Anchors/offset layout** for containers | PLANNED (deferred) | 0.3.7 decision: "anchors/offsets explicitly not in this alpha"; Container section documents free placement honestly | Requires stable container/child coordinate contract (exists). Not started. |
| **preload vs load distinct runtime semantics** | PLANNED | 0.3.8 requirement; blocks store `mode:'preload'|'load'` as data | Requires resource-loading runtime. |

## From the design-architecture anticipated system map (candidate boundaries)

| Item | Status | Source |
| --- | --- | --- |
| Engine core loop / time / lifecycle (`core` runtime side) | PLANNED | `agents/skills/design-architecture/SKILL.md` — "anticipated system map… to be finalized as systems are actually built" |
| Entities / game object model | PLANNED | same |
| Rendering / input / audio abstractions | PLANNED | same |
| Editor as consumer of engine APIs (instead of the current editor-owned model) | PLANNED | same — the future interface consumes runtime APIs; today the editor owns its own model (that is the current architecture, not a violation) |

## Explicitly recorded non-goals (do not plan silently)

- **Never invent "DarkScript" or imply execution in UI copy** — standing 0.3.5 rule.
- **No in-repo test framework until a dependency-policy decision is made** (see
  `pending_tasks.md`).
