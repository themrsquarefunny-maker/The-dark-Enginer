# Decision Log

> **Owner:** `project-documentation`. Append-only history: decisions are dated, sourced
> (user directive or recorded PR), and never rewritten — later decisions supersede earlier
> ones in the text below, while the historical entries stay. Current architecture lives in
> `architecture.md`; this file explains **why**.

## 2025-Q4 (Alpha 0.1 era) — foundations

- **D01 · Headless core.** Engine data/model modules never touch DOM (`src/core`), so a
  future runtime can serve editor, custom language and tooling alike. Source: Plan-1
  `design-architecture` ("the core stays headless").
- **D02 · Dependency-free ES modules.** No framework, no runtime packages, no network.
  Keeps the WebView bundle tiny and auditable. (Still true at 0.3.8; adding dependencies
  is a user decision.)
- **D03 · Classic-script bundle at `--target=chrome58`.** The APK must run on old Android
  System WebViews; esbuild fails the CI build on newer syntax — a machine check, not hope.
- **D04 · Boot-error shim.** A classic inline script in `index.html` turns startup
  failures (outdated WebView, module errors) into an on-screen panel instead of a black
  screen. Born from the real 0.1 "black screen" bug (missing clamp import + ES2020
  lowering).
- **D05 · Project format is versioned and sanitized.** Every load passes through
  `normalizeProject`; unknown node types are dropped safely; ids are preserved (scripts
  reference node ids).

## Alpha 0.2 — editor

- **D06 · DOM-transform viewport.** Nodes are DOM elements moved by CSS transforms, not a
  canvas scene — cheap, accessible, and works down the WebView floor. Canvas is reserved
  for thumbnails (and later preview compositing needs).
- **D07 · Tap-vs-drag dead zone.** Selecting must never pan or move; gestures get an
  explicit dead zone (root-cause fix of a real 0.3 bug, kept as a standing rule).

## Alpha 0.3 / 0.3.5 — visual scripting (editing only)

- **D08 · Editing-only contract.** Scripts are pure data. Nothing executes; UI copy says
  so explicitly everywhere. No invented runtime, no "DarkScript". (Superseded only when a
  runtime alpha ships.)
- **D09 · Scripts are assigned ONLY via Properties → SCRIPT DEL NODO.** Extend Node's type
  auto-reflects the assigned node and is not user-editable.
- **D10 · Root causes over visual patches.** Standing rule after 0.3.5's round of fixes
  (duplicate-project id remap, viewport content refresh). Recorded as a permanent
  engineering rule, not a one-off.
- **D11 · Only type-relevant properties are shown; block compatibility is explained.**
  Compatibility gates must say *why* a block is disabled, never silently hide it.

## Alpha 0.3.6 — layout fix

- **D12 · Full-screen layers live on `<body>`, not inside panels.** The script editor was
  constrained by the 288 px side panel; the fix made it a body-level overlay (z65) with a
  single scroll container and visible scrollbar. Standing pattern for full-screen
  workspaces (block library, assets browser followed it).
- **D13 · Escape layering.** Overlays yield Escape to higher layers (`.blklib`, `.aslib`,
  `.mo`, `.pop`) before handling it themselves — a popover must never lose Escape to a
  background overlay.

## Alpha 0.3.7 — Control correction

- **D14 · Control is a container, not a decoration.** Godot-inspired UI container node:
  no auto-rendered rectangle, no color properties, invisible in the running project,
  editor-only dashed selection guide. Children live in the parent's coordinate system;
  parent operations never disconnect children (delete reattaches at preserved absolute
  positions).
- **D15 · Honest scope statements in UI.** When something is deliberately not implemented
  (anchors/offsets in 0.3.7), the UI says so instead of pretending. ("When supported" →
  decided honestly, per user direction.)

## Alpha 0.3.8 — storage & data

- **D16 · IndexedDB with separated stores + content-addressed blobs.** The "Storage is
  full" era ended by fixing the actual cause (whole-project base64 blobs in ~5 MB
  localStorage), not by tightening error copy. Stores: meta/projects/scripts/assets/
  blobs/kv; identical bytes stored once, shared across projects.
- **D17 · Migrations are reversible and never delete.** Legacy localStorage keys are read
  for migration and then left untouched; nothing deletes projects/assets automatically;
  deletion is always user-confirmed.
- **D18 · Saves are transactional.** projects+scripts+meta commit together; failure
  preserves the last valid saved version.
- **D19 · Autosave policy.** Default on, 5 minutes, dirty-gated, never overlapping an
  in-flight write, never interrupting editing; failures surface honestly (status chip)
  and retry on the next tick.
- **D20 · Folder mirror is non-authoritative.** The browser database is always the
  working store; the user-chosen folder receives a best-effort plain-file mirror
  (project.json + Assets/). The app never pretends browser storage is a native
  filesystem; where the API is missing (Android WebView), it says so.
- **D21 · Bytes, not Blobs, in IndexedDB.** `blobs.bytes` stores `Uint8Array`
  (universally structured-cloneable across engines/WebViews); Blob conversion happens on
  read.
- **D22 · Event-source tagging.** `scripts:changed` carries `source:'edit'` when the
  script workspace emitted it, so the inspector refreshes without the workspace
  rebuilding itself under the user's cursor. (Lesson from the 0.3.7 stale-tree bug
  family: tree-shaped or self-owned data must not trigger full rebuilds of the editor
  that owns them.)
- **D23 · The verification bench stays external for now.** Zero-dependency repo policy
  kept; committing a test harness awaits an explicit user decision (ISSUE-004 / task U2).

## Cross-cutting standing rules (from user directives)

- Inspect before changing; never assume features/systems exist.
- One skill per folder + SKILL.md; design-architecture pass before implementing.
- Every control must work; validate the full workflow end-to-end.
- Preserve existing projects/formats across every change.
- Distinguish editing functionality from runtime functionality — never blur them.
