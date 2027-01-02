# The Dark Enginer — Architecture (as implemented)

> **Owner:** `project-documentation` skill. Present tense = implemented behavior, verified
> against commit `c977daf` (Alpha 0.3.8). Historical rationale lives in `decisions.md`;
> status/roadmap in `project_status.md`; data shapes in `technical_reference.md`.

## 1. What this is

A dependency-free web application (vanilla ES modules, no framework, no runtime npm
packages) that implements the **editing interface** of a game engine: project management, a
2D scene editor (Image / Control / Button nodes with a parent-child hierarchy), a visual
script editor (data model only — nothing executes), typed variables with inspector
integration, and a content-deduplicated asset system. It ships as a web page and as an
Android debug APK (Capacitor wrapper built in CI).

**Standing contract:** editing only. No runtime execution exists yet; no UI may imply
execution (see `decisions.md` — "editing vs runtime" and "no invented DarkScript").

## 2. Layering (verified import direction)

```
index.html ──► src/main.js ──► apps/* ──► core/* + ui/*
                 (boots menu;      (screens)   (headless model)
                  registers
                  screens)
```

- **`src/core` — headless, no DOM.** `project.js` (model), `scripts.js` (visual-scripting
  data model + validation), `storage.js` (IndexedDB persistence), `assets.js` (asset
  pipeline), `settings.js` (app prefs), `history.js` (undo/redo), `events.js` (EventBus).
  The core never imports apps or ui. This preserves the design-architecture rule that the
  future runtime must be separable from the interface.
- **`src/ui` — shared DOM components.** `dom.js` (attribute-based element builder),
  `icons.js`, `modal.js`, `toast.js`. Imports nothing from core.
- **`src/apps` — screens.** Each screen exports `mount(root, params)` and returns
  `{destroy}`; `router.js` enforces exactly one mounted screen (cleanup on navigation).

No circular imports exist (verified by scan — see `file_index.md` §3).
`core/scripts.js` intentionally imports nothing, which is what allows
`core/project.js` to sanitize scripts without a two-way dependency.

## 3. State and communication

**Single owners per state:**
- The editor screen owns all editor state (selected node, tool, dirty flag, save state)
  inside `editor.js`. Subcomponents never mutate the model directly except through
  controller methods (`ctrl.*`) or emitted events.
- `storage.js` owns persisted state (IndexedDB). `settings.js` owns app prefs (localStorage
  keys — the *only* remaining localStorage use besides the legacy-format leftovers kept
  for migration reversibility).
- The project object (`project` in `editor.js`) is the in-memory truth for the open
  project; saves serialize it into the storage documents.

**Two event channels:**
- `bus` (global, `core/events.js`) — app-level: `projects:changed`, `storage:ready`,
  `settings:changed`, `assets:changed`.
- `busE` (editor-local, created per editor instance) — `np:changed` (node add/update/
  remove/canvas), `sel:changed`, `dirty:changed`, `mode:changed`, `scripts:changed`
  (tagged `{source:'edit'}` when emitted by the script workspace itself, so the
  Properties inspector refreshes its @see section without the workspace rebuilding
  itself), `save:state` (phase: saving/saved/failed), `hist:changed`, `tool:changed`,
  `proj:changed`, `prefs:changed`.

**Mutation discipline:** all model mutations go through `editor.js` primitives
(`addNodeRaw`, `removeNodeRaw`, `patchNodeRaw`) which emit the right events and mark the
project dirty; user-level operations wrap them in `history.commit` for undo/redo. Live
gestures update without history and commit once on release (`endTransform`).

## 4. Persistence architecture (0.3.8)

IndexedDB database `tde-engine` v1 with six stores — `meta`, `projects`, `scripts`,
`assets`, `blobs`, `kv` (full schemas in `technical_reference.md`). Key properties:

- **Logical separation:** metadata/thumbnails, project documents (canvas+settings+nodes),
  scripts, asset records (no binary), content-addressed blobs (bytes), and internal kv.
- **Deduplication:** blobs are keyed by SHA-256 content hash; identical files are stored
  once and shared across projects (duplicate-project copies asset *rows*, not bytes).
- **Atomicity:** a save writes projects+scripts+meta in one transaction; failure aborts
  the whole write, preserving the last valid saved version.
- **Migration:** one-time `initStorage()` at boot converts legacy single-blob localStorage
  projects into the new stores, extracting embedded dataURL images into deduplicated
  assets and rewriting `node.src` to `res://Assets/<filename>` references. Legacy
  localStorage keys are never modified or deleted (reversible migration by design).
- **Fallback:** when IndexedDB is unavailable, an in-memory backend keeps the app running
  and the UI honestly reports session-only persistence.
- **Images in the editor:** `node.src` holds an asset *reference*, not data. Rendering
  resolves references to object URLs through a per-project cache (`core/assets.js`);
  thumbnails and previews resolve the same way.

**Non-authoritative folder mirror:** when the user picks a folder (File System Access
API; desktop browsers only — Android WebView lacks it and the UI says so), saves are
mirrored as plain files (`<folder>/TheDark Enginer/<project>/project.json` + `Assets/`).
The browser database always remains the working store; the mirror is a best-effort
backup, and its failures never block a save.

## 5. Editor architecture

Composition root `editor.js` wires: `navbar` (top bar incl. save-status chip, Assets
button, project/editor settings modals), `toolbar` (editing tools), `nodepanel`
(three-section side panel), `viewport` (DOM-based scene editing), `preview` (overlay),
`thumbnail` (on-save canvas render), plus the script workspace and asset browser as
body-level full-screen layers.

**Viewport model:** nodes are absolutely-positioned DOM elements inside a zoomable/pannable
`.cnv`. Each node element carries class `t-<type>`; its content comes from
`nodeContentEl` (Image: asset-backed `<img>` or empty placeholder; Control: an empty
invisible `.vp-ctrl`; Button: label + colors). Children are positioned **relative to their
parent** (`parentId`); rendering computes absolute offsets by walking the parent chain
(`nodeAbsOffset`), and draw order is parents-before-children (`drawOrder`, cycle-safe).
Moving a parent moves the subtree; deleting a parent reattaches children one level up
with their absolute positions preserved (undoable).

**Hierarchy of overlays (z-order):** preview 60 < script editor 65 < modals 70 <
popovers 80 < block library / assets browser 85 < toasts 90. The script editor is a
body-level full-screen overlay (not a panel child) with a single scroll container — a
deliberate fix recorded in `decisions.md` (0.3.6).

**Script editing:** scripts are data (`core/scripts.js`). The workspace renders recursive
block trees with per-type editors; a compatibility system gates which blocks are offered
where (node-type compatibility, declaration-area rules, elif/else chain order, return
only in custom functions, preload/load require a resource variable). Validation
(`validateScript`) is centralized in the core and covers structure, names, types, values,
annotations, asset existence, placement and nesting (depth cap 4).

**Typed variables and the inspector:** `var` blocks carry `{name, vtype, value, ann}`.
The `@see` annotation exposes the variable in the node's Properties → SCRIPT VARIABLES
section with the same per-type editors used in the script workspace (`varvalue.js`);
inspector edits write back into the block and emit `scripts:changed` so both views stay
synchronized in both directions. `@atload` is stored data marking initialization-at-ready
(runtime honoring is future work and is documented as such).

## 6. Build and distribution

`.github/workflows/build.yml`: Node 20 + JDK 17 + inline Android SDK preparation;
generates a Capacitor 6 wrapper (never committed); bundles the app with esbuild into a
single classic script (`--target=chrome58`, build fails on newer syntax) and patches
`index.html` to load it; generates launcher icon/splash from `assets/` via
`@capacitor/assets` (`continue-on-error`); assembles a debug APK, uploads it as an
artifact on every push and publishes a GitHub Release on main pushes. CI verifies
**buildability**, not feature correctness (feature verification is the external jsdom
bench + user device testing — see `project_status.md`).

## 7. Known limitations (verified, stated)

- No runtime execution of any kind; preview renders the scene statically.
- Expression model supports one operation level (operands are literals/variables); no
  nested operation chains (documented UI boundary).
- Block nesting depth cap = 4; scripts ≤ 50 per project, blocks ≤ 300 per script.
- Anchors/offset layout systems do not exist (free placement only) — explicit decision.
- Folder mirroring requires File System Access API (not available on Android WebView;
  in-app storage fallback shown there).
- The jsdom test bench is external and ephemeral — not committed to the repository.
- Duplicate imports exist in `scripteditor.js` and `settings.js` (cosmetic debt).
- Real-device behavior is user-reported, not re-verifiable in this sandbox.
