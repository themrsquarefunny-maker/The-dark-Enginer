---
name: design-architecture
description: >
  Structural blueprint skill for The Dark Enginer. Establishes modular
  architecture, consistency, maintainability and scalability standards for engine
  systems, plus design principles for the future Visual Scripting interface and
  editor. Use it before and while implementing any new system, and when reviewing
  structure.
---

# design-architecture

Decide the shape before writing the code. This skill defines how systems in The
Dark Enginer are structured, organized, and kept consistent, so the engine stays
modular, maintainable, and scalable as it grows from first code to a full
development ecosystem.

## Role in the skill system

- Designs and governs **structure**: module boundaries, dependencies, interfaces,
  and conventions.
- Its designs feed `performance-analysis`: performance targets are set at design
  time and measured against later.
- It does **not** measure performance (`performance-analysis`) and does not apply
  performance changes (`optimization-engine`) — but optimizations must not
  violate its modularity rules; if one seems to, it is escalated as a design
  decision.

## Core principles

1. **Design before code.** No system starts as an accident. Before implementing
   a system, write a short design pass:
   - **Purpose** — one sentence: what this system is responsible for.
   - **Boundary** — what is explicitly out of scope (belongs to another system).
   - **Interface** — what it exposes to other systems; what stays internal.
   - **Data** — what state it owns; how others read or affect it.
   - **Performance target** — the measurable budget this system must meet
     (measured later via `performance-analysis`).
   - **Dependencies** — what it needs from other systems, by interface.
2. **Single responsibility per module.** A module named for one job does one
   job. If describing it requires "and", split it or question the boundary.
3. **Explicit dependencies.** Modules depend on declared interfaces, not on each
   other's internals. No reaching into another module's private state.
   Dependency direction runs from high-level features toward low-level core —
   never the reverse.
4. **One owner per state.** Every piece of runtime state has exactly one owning
   system. Others read it through the owner's interface or subscribe to its
   events. No parallel copies of the same truth.
5. **Composition over inheritance.** Prefer small collaborating pieces; avoid
   deep inheritance chains and god-objects.
6. **Minimal public API.** Expose what other systems need, nothing more.
   Internal helpers stay internal. A small surface is easier to keep compatible.
7. **The core stays headless.** Engine systems must not depend on any editor or
   UI. The future interface (editor, Visual Scripting UI) consumes engine APIs —
   never the reverse. This is what will later let the same runtime serve the
   custom scripting language and any other tooling.

## Anticipated system map

Candidate boundaries only — to be finalized as systems are actually built. No
module may exist outside this map; new systems either fit it or extend it
deliberately.

- **core** — engine loop, time, lifecycle; owns the frame loop.
- **visual-scripting** — graph model, block registry, evaluation runtime; the
  first pillar. The graph model must stay separable from its visual
  representation, so the future custom language can target the same runtime.
- **events** — decoupled message passing between systems.
- **resources** — asset loading, caching, lifetime.
- **entities** — game object model and composition.
- **rendering / input / audio** — platform-facing systems behind narrow
  abstractions.
- **language-runtime** *(future)* — the custom scripting language, targeting the
  same graph and evaluation runtime.
- **interface** *(future)* — editor and Visual Scripting UI; consumes engine APIs
  only, and is consumed by no engine system.

## Consistency standards

- **One system per folder.** Folder name matches the system name. Entry point
  and public API sit at the top level of the folder; internals nest below.
- **Uniform module shape.** Every system follows the same skeleton: a clear
  entry point, a public API surface, and hidden internals.
- **Naming.** The first implemented system sets the naming precedent (language,
  casing, file layout). Record that precedent in the project documentation as
  soon as it exists, and follow it everywhere after. Never introduce a second
  convention.
- **Tests.** Every system is testable in isolation through its public interface.
  Decide once where tests live, and stay consistent.
- **Dependencies.** External libraries are chosen deliberately (demonstrated
  need, not convenience), documented, and kept few. Each one is a long-term
  maintenance and performance commitment.

## Maintainability rules

- Files are focused: split when a file serves two responsibilities or two
  audiences — not to chase a line count.
- A system's public behavior is documented at its interface (doc comments or a
  short interface doc), not buried in implementation.
- Changes respect boundaries: a fix or feature that requires reaching across
  module boundaries is a design smell — resolve the boundary first.
- Deprecate before removing: public APIs change through a visible transition,
  never silently.

## Scalability rules

- Prefer data layouts that iterate well (contiguous, predictable) for systems
  expected to process many objects per frame; state them as performance targets
  for `performance-analysis`.
- Avoid global singletons except a small, documented core set (e.g. engine
  clock, service registry if genuinely needed). Everything else is passed
  explicitly.
- Use events for many-to-many decoupling; use direct interface calls where the
  relationship is one-to-one and ordering matters.
- Keep growth paths open: the Visual Scripting runtime, the custom language, and
  the editor must be able to evolve independently — no system may hard-code
  assumptions about another's internals.

## Design review checklist

Run this before approving any new system, and whenever structure is in doubt:

- [ ] One-sentence responsibility, with a clear boundary from neighboring systems?
- [ ] Dependencies explicit, pointing toward core, with no private-state access?
- [ ] State ownership: exactly one owner per piece of runtime state?
- [ ] Public API minimal; internals hidden?
- [ ] Testable in isolation through its public interface?
- [ ] Performance target stated (measurable budget and conditions)?
- [ ] Headless core respected — no UI or editor dependencies inside engine systems?
- [ ] Placed in the system map (or the map deliberately extended)?
- [ ] No speculative features built ahead of need?

## Do / Don't

Do: a short design pass before code; explicit interfaces; single state ownership;
a headless core.

Don't: start coding without a boundary statement; let UI concepts leak into the
core; introduce second conventions; build speculative abstractions for imagined
needs.
