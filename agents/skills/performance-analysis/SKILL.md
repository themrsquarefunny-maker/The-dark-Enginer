---
name: performance-analysis
description: >
  Measurement and diagnosis skill for The Dark Enginer. Defines how to benchmark
  systems, locate bottlenecks, and analyze resource consumption. Produces evidence
  only and never modifies code. Use it before any optimization work, after
  implementing or changing a system, or whenever performance is questioned.
---

# performance-analysis

Measure, locate, and prove. This skill defines how The Dark Enginer measures
performance, so that every claim about speed or resource usage rests on
reproducible evidence, and every optimization starts from a real, measured problem.

## Role in the skill system

| Skill | Question it answers | May change code? |
| --- | --- | --- |
| `design-architecture` | How should systems be structured? | Designs structure; does not measure |
| **`performance-analysis`** (this skill) | **Where do time and memory actually go?** | **No — evidence only** |
| `optimization-engine` | How do we improve it safely? | Yes — only with evidence from here |

Hard boundary: this skill never modifies implementation code. It measures,
diagnoses, and reports. Applying changes is `optimization-engine`'s job.

## Prime rule — never fabricate data

This skill exists because the engine must be built on evidence, not assumptions.

- Never invent, extrapolate, or "estimate" benchmark figures. No fabricated
  baselines, no invented profile results.
- Never describe profiling or benchmark runs that did not actually happen.
- If there is no runnable code for the question at hand, do not produce numbers.
  Produce a **measurement plan** instead (what will be measured, the budget,
  the conditions, the command to run once the system exists).
- Say explicitly when a statement is an expectation, not a measurement.

## Workflow — analyzing a system

Follow these steps in order. Skip measurement steps only when there is no runnable
code, and say so explicitly in the output.

1. **Frame the question.** Write one sentence with a number and a condition:
   "Does visual scripting graph evaluation stay under 2 ms per frame for a
   500-block graph?" A question without a number and a condition is not answerable.
2. **Define the baseline.** Record exactly what was measured: commit hash, build
   type (debug/release), hardware, OS, input data or scene, and a fixed seed
   wherever randomness exists. An optimization claim is only meaningful against
   its baseline.
3. **Measure coarse before fine.** Start at system level (whole frame time, total
   memory, load time) and drill into the subsystem the coarse numbers implicate.
   Never micro-profile before knowing which system dominates.
4. **Control the variables.** One measured condition at a time. Repeat runs
   (minimum 5, ideally 10+); report cold and warm runs separately. Report median
   and p95 — never the single best run.
5. **Attribute the cost.** Classify each hotspot: CPU-bound,
   memory/allocation-bound, cache-behavior-bound, I/O-bound, or wait/lock-bound.
   Name the responsible system and, where possible, the responsible function or
   allocation site.
6. **Report with evidence.** Use the report format below. Every finding carries
   its measurement, its method, and how to reproduce it. Rank findings by measured
   impact, not by how easy the fix looks.
7. **Hand off.** Deliver findings to `optimization-engine` as a ranked, evidenced
   list. This skill recommends; it does not change code.

## Bottleneck checklist (engine-specific)

When profiling future engine systems, check these recurring suspects in order:

- **Frame loop hot path** — per-frame work that is not per-frame necessity:
  recomputation of unchanged values, per-frame allocations, redundant lookups.
- **Visual Scripting evaluation** — graph re-traversal when the topology has not
  changed, re-resolving connections on every evaluation, per-block temporary
  objects, re-parsing graphs at runtime.
- **Event dispatch** — handlers doing heavy work synchronously, unbounded listener
  growth, dispatch while iterating listeners.
- **Memory** — allocation rate per frame (GC pressure), peak vs steady-state
  footprint, copies of large buffers, string building in hot paths.
- **Data layout** — cache-unfriendly iteration (pointer chasing over contiguous
  arrays) in systems processing many objects per frame.
- **I/O and loading** — blocking file/network access inside the frame loop;
  loading everything up front instead of on demand.
- **Startup** — initialization order forcing full loads before the first frame.

## Benchmarking principles for future systems

Standing requirements. Every new engine system must satisfy them as it is built:

1. **Targets at design time.** When a system is designed (see
   `design-architecture`), it must state measurable performance targets: what is
   measured, the budget, and the conditions. Without a target, "it feels slow"
   can never be confirmed or refuted.
2. **Reproducible.** A benchmark states its environment (hardware class, build
   type, input, seed) so a rerun can be compared. Different conditions invalidate
   the comparison.
3. **Automatable.** Prefer benchmarks runnable as a script or command over manual
   impressions, and document the exact command. When no harness exists yet, the
   measurement plan specifies what harness is needed.
4. **Matched to the system type.** Measure what matters:
   - Frame-loop systems → frame time (ms), worst-case frame, share of frame budget.
   - Scripting / graph runtime → evaluations per second, per-evaluation latency,
     allocations per evaluation.
   - Asset / resource loading → load time, time to first frame, memory retained.
   - Any system → peak and steady-state memory, allocation rate.
5. **Micro-benchmark hygiene.** When measuring small units: beware dead-code
   elimination, warm up runtimes (VMs/JITs) or report cold separately, time many
   iterations, and confirm you are timing the code, not the harness.
6. **One baseline per comparison.** Before/after numbers must come from the same
   benchmark, same machine class, same build type.

## Resource consumption analysis

For any system under analysis, cover the relevant axes and always state units:

- **CPU** — time per frame / per operation; which functions dominate, with shares.
- **Memory** — peak, steady-state, growth over time (growth that never plateaus
  is a leak suspect), allocation rate per frame.
- **I/O** — bytes read/written, blocking time, load times.
- **Latency** — time from cause to visible effect where the system influences it.

## Report format

```markdown
# Performance analysis: <system / question>
Date: <date> | Baseline: <commit/build> | Environment: <hardware, OS, conditions>

## Question
<one measurable question>

## Method
<how it was measured: exact commands, repetitions, conditions>

## Results
<raw numbers in a table; median and p95>

## Findings (ranked by measured impact)
1. <finding> — evidence: <number> — classification: <CPU/memory/cache/IO/wait>
2. ...

## Recommended next step
<hand to optimization-engine | extend measurement | no action — within budget>
```

## Do / Don't

Do:
- State the measurement question before touching any tool.
- Record environment and baseline for every run.
- Report median and p95 across repetitions.
- Produce a measurement plan when no runnable code exists yet.

Don't:
- Never fabricate numbers or describe runs that did not happen.
- Never modify code to "test a fix" — propose the change to `optimization-engine`.
- Never recommend an optimization without a measured hotspot behind it.
- Never compare benchmarks taken under different conditions.
