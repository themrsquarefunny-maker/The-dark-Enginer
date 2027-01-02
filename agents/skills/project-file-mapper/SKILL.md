---
name: project-file-mapper
description: >
  Project exploration and file-identification skill for The Dark Enginer. Maps
  how the repository is organized, identifies where every system, component and
  function lives, traces import/dependency relationships, and maintains a
  verified file index. Use it whenever a task needs to locate implementation,
  understand which files are involved, or check what depends on what. Produces
  verified knowledge only — it never modifies application code.
---

# project-file-mapper

Know exactly what exists and where. This skill explores the actual repository of
The Dark Enginer, documents every relevant file's responsibility and
relationships from evidence (imports, exports, code, build configuration), and
keeps `agents/project-knowledge/file_index.md` accurate as the codebase changes.
It is the entry point for most other skills: they ask it where things live.

## Role in the skill system

| Skill | Question it answers | May change code? |
| --- | --- | --- |
| **`project-file-mapper`** (this skill) | **Where does something live, and what does it touch?** | **No — verified knowledge only** |
| `design-architecture` | How should systems be structured? | Designs structure |
| `performance-analysis` | Where do time and memory actually go? | No — evidence only |
| `optimization-engine` | How do we improve it safely? | Yes — with evidence |
| `project-documentation` | What does the implementation actually do? | Docs only |
| `project-progress-tracker` | What is implemented vs planned? | Docs only |
| `bug-investigator` | Why does something fail? | Proposes fixes; applies only when authorized |

This skill never rewrites the first three Plan-1 skills and never edits
application code. Its only writable outputs are the knowledge documents it owns
(see "Document ownership").

## Purpose and scope

In scope:
- Repository discovery: directories, files, entry points, generated/CI-only files.
- Per-file responsibility analysis backed by actual code inspection.
- Import/export tracing and reverse-dependency ("who breaks if I touch this") mapping.
- Maintaining `agents/project-knowledge/file_index.md` incrementally.
- Localization: given a development task, name the files that must be
  investigated, in which order, and why.

Out of scope:
- Judging whether the architecture is *good* (that is `design-architecture`).
- Describing runtime behavior in depth (`project-documentation`,
  `technical_reference.md`).
- Deciding feature status (`project-progress-tracker`).
- Root-cause analysis (`bug-investigator` — which consumes this skill's maps).

## When to activate it

- Any task that names a system, feature, screen, block type or bug and you do
  not yet know all files involved.
- Before editing any file: confirm it exists, is active, and check its
  dependents in `file_index.md`.
- After any commit that adds/removes/renames files or changes imports.
- When another skill asks for "the files involved in X".

## When NOT to activate it

- The task is purely conceptual and no file needs to be touched.
- The question is "why does X fail" beyond locating the code — hand the located
  files to `bug-investigator` instead of diagnosing here.
- Measuring performance or proposing optimizations.
- The repository has not changed and a fresh index exists — reuse it instead of
  rescanning (that is the point of incremental indexing).

## Required inputs

- A task, feature, system name, or file path in natural language.
- Optionally: a constraint ("only touch editor files", "do not break CI").

## Operating procedure — full repository discovery

Run a full discovery pass when the index is missing, stale, or after structural
changes. Work from evidence, never from filenames alone:

1. **Locate the project root.** Verify with `git ls-files` (the tracked file
   list is ground truth) and `git log --oneline -1` (record HEAD in the index
   header so staleness is detectable).
2. **Map directories.** Current layout (verify before asserting):
   `src/core` (headless model), `src/ui` (shared DOM components), `src/apps`
   (screens: menu, library, settings, about, editor), `src/apps/editor`
   (editor subcomponents), `src/styles` (CSS), `assets` (icon/splash),
   `.github/workflows` (CI), `agents` (this skill system).
3. **Classify every tracked file** with one status:
   `active` (loaded in the app or build), `config` (build/CI),
   `asset` (binary/static), `docs`, `generated-in-CI` (produced by the
   workflow, e.g. the Capacitor `wrapper/` — never committed),
   `obsolete` (superseded, kept intentionally), `unknown` (could not verify).
   Only mark `obsolete`/`unused` with evidence (e.g. nothing imports it and it
   is not an entry point); say "potentially unused" when evidence is partial.
4. **Read entry points.** `index.html` loads three stylesheets, a classic
   boot-diagnostics script, and `src/main.js` as its only module entry.
5. **Trace imports/exports.** For every `.js` file extract `import ... from`
   specifiers (resolve relative paths to repo paths) and `export` names. This
   yields the dependency graph and the reverse graph.
6. **Check for cycles.** A cycle exists if A imports B and B imports A
   transitively. Verified state (re-verify each pass): the core is
   cycle-free — `core/scripts.js` imports nothing, `core/project.js` imports
   `scripts.js` only, `core/storage.js` imports `project.js`, `scripts.js`,
   `events.js`. Known intentional cycle *avoidance* (a design decision, see
   `decisions.md`): `scripts.js` stays import-free so `project.js` can
   sanitize scripts without a two-way dependency.
7. **Record UI-layer files that the import scan misses.** `src/styles/*.css`
   are linked from `index.html`, not imported by JS. Note them explicitly.
8. **Update `file_index.md`.** Rewrite only the sections that changed; bump
   the "Last verified against" header.

## Per-file record format (the index)

Every relevant file entry carries exactly these fields:

```markdown
### path/to/file.js
- Type: ES module | classic script | CSS | SVG | PNG | YAML | Markdown
- Responsibility: <one sentence, verified by reading the file>
- Key exports: <names> | entry point: yes/no
- Imports: <repo paths> | Imported by: <repo paths>
- Systems touched: <core-model / storage / editor-UI / ...>
- Status: active | config | asset | docs | generated-in-CI | obsolete | potentially-unused | unknown
- Notes: <evidence-based observations, e.g. duplicate imports, size hazards>
```

Do not invent responsibilities. If a file's role is not clear from its code,
say `unknown — needs investigation` in Notes.

## Verified project shape (baseline; re-verify before use)

- **Entry:** `index.html` → `src/main.js` (registers 5 screens via
  `src/apps/router.js`, runs storage bootstrap, boots the menu).
- **Core (headless, no DOM):** `core/project.js` (project/node model, hierarchy
  helpers), `core/scripts.js` (visual-scripting data model, block registry,
  validation — the largest module, ~900 lines), `core/storage.js` (IndexedDB
  persistence, migration, assets rows, folder mirroring, ~730 lines),
  `core/assets.js` (asset import/dedupe/usage scanning), `core/settings.js`
  (app settings), `core/history.js` (undo/redo), `core/events.js` (EventBus).
- **UI shared:** `ui/dom.js`, `ui/icons.js`, `ui/modal.js`, `ui/toast.js`.
- **Screens:** `apps/menu.js`, `apps/library.js`, `apps/settings.js`,
  `apps/about.js`, `apps/create-project.js`, `apps/editor/editor.js`
  (controller; wires navbar/toolbar/nodepanel/viewport/preview/thumbnail).
- **Editor subcomponents:** `viewport.js` (~490 lines; gestures, node elements),
  `scripteditor.js` (~1050 lines; the biggest file — scripts list + full-screen
  workspace + per-type block editors), `nodepanel.js` (~650 lines; three-section
  panel + inspector), `preview.js`, `navbar.js`, `assetpicker.js`,
  `blocklibrary.js`, `expression.js`, `varvalue.js`, `thumbnail.js`,
  `toolbar.js`.
- **Styles:** `styles/base.css` (tokens/reset), `components.css` (buttons,
  modals z70, popovers z80, toasts z90), `screens.css` (~575 lines; screen +
  editor + overlay layouts; script overlay z65, asset browser / block library
  z85).
- **Config/CI:** `.github/workflows/build.yml` (esbuild bundle → Capacitor
  wrapper → debug APK; wrapper is generated in CI, never committed).
- **Known code-health observations (verified, not bugs):** `scripteditor.js`
  has a duplicate import of `core/scripts.js`; `settings.js` imports
  `core/storage.js` and `ui/dom.js` twice. Harmless but worth knowing before
  editing import blocks.

## Localization procedure — "where do I implement X?"

1. **Parse the request** into concrete systems: which screens, which core
   modules, which data structures.
2. **Consult the index** (imports / imported-by columns). Do not guess.
3. **Verify uncertain paths** by opening the file and checking the symbols you
   plan to reference exist. Never edit based on an index entry you have not
   seen; the index can be stale.
4. **Produce the localization answer** in this shape:
   - Primary files (must change) — why each one.
   - Related files (must read; may need small changes) — why.
   - Files that must NOT be touched unnecessarily — why (e.g. core headlessness).
   - Investigation order (which file to read first).
   - Consumers at risk (from the reverse-dependency map).
5. **Hand off.** If the task is a bug, pass the file list to
   `bug-investigator`; if it is a design change, to `design-architecture`.

Worked example (verified against the current tree): "add a new node type" →
primary: `core/project.js` (`NODE_TYPES` registry + `createNode` defaults),
`src/apps/editor/nodepanel.js` (creation flows, per-type inspector), `viewport.js`
(`nodeContentEl`), `thumbnail.js`, `preview.js`; related: `core/scripts.js`
(`BLOCK_DEFS` nodeTypes compatibility); do-not-touch: `core/storage.js` (loads
whatever `normalizeProject` accepts), CI. Consumers at risk: every `NODE_TYPES[n.type]`
lookup in the editor — grep before finalizing.

## Incremental indexing rules

- **Reuse before rescan.** If the index header commit matches HEAD and no file
  was added/removed/renamed by you, use it as-is.
- **Update triggers:** any commit touching the file set; any import added or
  removed; any module moved; any new top-level directory; any change to
  `index.html` or `build.yml`.
- **Staleness detection:** compare the index header ("Last verified against
  `<short-hash>`, `<date>`, tracked-file count N") with `git ls-files | wc -l`
  and HEAD. A mismatch marks the index stale: re-verify affected sections
  before use, and re-run full discovery when the file set changed.
- **Never delete information silently.** When a file is removed, move its entry
  to an "Removed files (historical)" section with the commit that removed it.

## Document ownership

| Document | Owner (writes) | Contributors (verified facts only) |
| --- | --- | --- |
| `agents/project-knowledge/file_index.md` | **project-file-mapper** | any skill may report file moves/additions |

All other knowledge files have different owners — see each skill's SKILL.md.
Cross-skill rule: conflicting information must be investigated at the source
(the code) before any document is updated; changes are traceable (cite the
commit or file/line inspected).

## Limitations and safety rules

- This skill describes the repository as it is; it never refactors, renames,
  or deletes files "for clarity". Suggestions go to `design-architecture`.
- The test bench used during development (jsdom + fake-indexeddb suites) is an
  **external, ephemeral workspace, not committed** — the index records this
  fact; do not invent in-repo test files.
- CI-generated files (`wrapper/`, APK artifacts) do not exist in the repo; do
  not index them as source files.
- Binary files (`assets/*.png`) are listed, not analyzed byte-wise.

## Validation criteria

- Every path listed in the index exists (`git ls-files` cross-check).
- Every import edge in the index is literally present in the source file.
- No entry claims a responsibility without the file having been read this pass
  or in a previous pass recorded in the index.
- Status labels use the fixed vocabulary; `unknown` is used rather than guessing.
- Cycle claims are backed by the actual import edges.

## Examples of correct usage

Correct: "Before touching autosave, file-mapper says `editor.js` owns the timer
and `navbar.js` renders the chip; reverse deps show only the editor emits
`save:state` — investigation order: editor.js → navbar.js."
Incorrect: "Autosave is probably in storage.js because it's about saving."
(That is a filename-based assumption — the timer lives in `editor.js`.)

## Common failure modes (avoid)

- Trusting the index after a reorganization without re-verification.
- Treating `potentially-unused` as `obsolete` and recommending deletion.
- Listing CI-generated files as repo source.
- Answering localization questions from memory instead of the graph.
- Editing files while "mapping" — mapping never edits.

## Completion checklist

- [ ] HEAD recorded in the index header; file count cross-checked.
- [ ] Every relevant file has type/responsibility/imports/dependents/status.
- [ ] Import edges re-verified this pass (or unchanged since last pass).
- [ ] Uncertain items marked `unknown`, not guessed.
- [ ] Localization answers cite files and reasons, not assumptions.
- [ ] No application code was modified.
