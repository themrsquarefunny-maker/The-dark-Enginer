---
name: optimization-engine
description: >
  Safe optimization skill for The Dark Enginer. Applies performance and resource
  improvements only on top of measured evidence, preserving behavior, public APIs
  and compatibility. Use it when performance analysis has identified a confirmed
  bottleneck, or when reviewing new code for preventable waste.
---

# optimization-engine

Improve safely, prove the gain, keep the behavior. This skill applies optimizations
to The Dark Enginer under a strict evidence-first, behavior-preserving contract.
It is the only one of the three performance-related skills that changes code.

## Role in the skill system

- Receives **evidence** from `performance-analysis`: measured, ranked bottlenecks.
- Applies **changes** to code, with verification before and after.
- Must not violate the structural rules of `design-architecture`: an optimization
  that breaks modularity is rejected — escalated to `design-architecture` as a
  design decision instead.

## Prime rule — evidence before change

No optimization is applied without:

1. A **measurement** showing the problem (from `performance-analysis`), or a
   demonstrable, self-evident inefficiency in code under review (e.g. an O(n²)
   pass over every object, every frame); and
2. A reason to believe the path is **worth** optimizing: it sits on a measured
   hot path, or its cost is a meaningful share of the relevant budget.

Refuse speculative micro-optimization. "This could probably be faster" is not
evidence. Refuse optimizing cold code — work that runs once at startup or at
edit time rarely deserves added complexity to save microseconds.

## Safety contract (every optimization, no exceptions)

1. **Behavior preserved.** Observable behavior stays the same. If tests exist,
   they pass before and after. If they do not, first add a characterization
   check (a test that pins the current correct behavior) before touching code.
2. **Compatibility preserved.** Public APIs, serialized graphs, and data formats
   are not broken. If an optimization would require a format or API change,
   stop and route it through `design-architecture` as a design decision first.
3. **One change at a time.** Each optimization is a small, separable change with
   a clear revert path. No bundled "while I'm here" edits.
4. **Baseline first.** The relevant benchmark is run, or taken from a recorded
   baseline, before the change.
5. **Verify after.** Re-run the same benchmark under the same conditions:
   - Measurable improvement → keep, and record before/after numbers.
   - No improvement, or a regression → revert, and record why.
   - Improvement but correctness doubt → revert, investigate, retry differently.
6. **Document.** Every kept optimization records: what changed, the evidence
   behind it, the measured before/after, and any trade-off (memory for speed,
   readability, added state). Record it in the change record (commit or PR
   description); once project documentation exists, mirror it there.

## Workflow

1. **Intake.** Take the ranked findings from `performance-analysis`. Pick the
   item with the best impact-to-effort ratio. State in one sentence what will be
   optimized and why the evidence justifies it.
2. **Plan.** Choose the smallest strategy from the catalog below that resolves
   the measured problem. List what must remain identical (API, behavior, formats).
3. **Guard.** Ensure a correctness check exists (existing tests, or a new
   characterization check). Record the baseline.
4. **Apply.** Make the single change.
5. **Verify.** Correctness checks pass; re-run the benchmark; apply the decision
   rule from the safety contract (rule 5).
6. **Record or revert.** Document the outcome either way — kept optimizations and
   reverted attempts are both useful history.

## Strategy catalog

Ordered from safest and highest-leverage to most specialized. Prefer the simplest
strategy that resolves the measured problem.

**Elimination (usually best):**
- Remove work that does not need to happen: redundant recomputation, duplicate
  lookups, calculations whose results are never used.

**Movement out of hot paths:**
- Hoist invariant work out of per-frame loops; compute once per change instead of
  once per frame (dirty flags, with explicit invalidation).
- Move blocking I/O out of the frame loop (deferred or asynchronous loading).

**Allocation reduction:**
- Reuse buffers and objects instead of allocating per frame (object pooling for
  short-lived frame objects; define pool sizing and reset semantics).
- Avoid boxing, temporary strings, and per-iteration container copies in hot paths.
- For Visual Scripting evaluation: resolve graph connections and compile the graph
  once at load/edit time; never re-parse or re-resolve per evaluation.

**Data structure and algorithm:**
- Replace structures that fit the access pattern badly (frequent membership tests
  in a list → set/map; ordered iteration plus random lookup → the right structure).
- Batch or spatially partition operations that touch many objects.
- Early-out: cheap rejection tests before expensive work.

**Caching:**
- Cache only with a stated invalidation rule: what invalidates it, who
  invalidates it, and when. A cache without an invalidation rule is a future
  bug, not an optimization.

**Concurrency and parallelism (last resort):**
- Only when a measured, sizable win exists and the work separates cleanly.
- Document every shared boundary: who owns what, who synchronizes what.
- If the complexity exceeds the measured benefit, reject it.

## Prevention duty — reviewing new code

When reviewing newly written engine code, flag preventable waste early —
prevention is cheaper than optimization:

- per-frame allocations or temporary object churn,
- O(n²) or worse logic over per-frame collections,
- blocking I/O inside the frame loop,
- recomputation of values that have not changed,
- caches without invalidation rules,
- copies of large data where references suffice.

Prevention flags cite the principle and the code location. Impact estimates are
expressed as concerns, not as facts — a measured claim belongs to
`performance-analysis`.

## Refusals — when NOT to optimize

Decline (and explain why) when:

- There is no measurement and the path is not obviously hot.
- The target runs rarely (initialization, edit-time tools) and the change buys
  lasting complexity.
- The change would break behavior, formats, or public APIs without a design
  decision.
- The change trades away readability, or the modularity rules of
  `design-architecture`, for an unmeasured or marginal gain.
- The system is still changing rapidly — optimize stable code.

## Do / Don't

Do: baseline → one change → verify → record (or revert). Keep APIs and behavior
identical. Document every outcome.

Don't: bundle changes; optimize without evidence; cache without invalidation
rules; add threading without a measured win; present unverified speedups as
optimizations.
