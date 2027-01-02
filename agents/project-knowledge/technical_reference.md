# The Dark Enginer — Technical Reference

> **Owner:** `project-documentation` skill. All shapes below are copied from source at
> commit `c977daf` (Alpha 0.3.8). When the code changes, change these examples in the same
> pass (`project-documentation` maintenance procedure).

## 1. Node schema (`core/project.js` — `createNode`)

```js
{
  id: 'node_xxxx',            // string, preserved on load if valid; uid('node') for new
  type: 'image'|'control'|'button',
  name: 'Button',             // ≤ 60 chars
  x: 0, y: 0,                 // relative to parent; clamped 0..8192
  w: 320, h: 180,             // clamped 8..4096
  parentId: null,             // null = top level
  minW: 0, minH: 0,           // container minimums (Control), 0..4096
  rot: 0,                     // degrees, ±360, 0.1 precision
  sx: 1, sy: 1,               // Image content scale, 0.05..20
  text: '',                   // button label, ≤ 60 chars
  color: '#f2f2f4',           // button background (hex-validated)
  textColor: '#0b0b0d',       // button text color
  src: '',                    // Image: asset reference 'res://Assets/<name>' or ''
}
```

Type defaults: image `{w:320,h:180}`; control `{w:280,h:160,container:true}` (no color
properties — 0.3.7 contract); button `{w:200,h:48,text:'Button',color,textColor}`.
`normalizeProject` drops unknown node types, re-clamps fields, repairs broken
parent chains (`validateParents`: self/missing/cyclic → null).

## 2. Project document (IndexedDB `projects` store)

```js
{ id, name,                       // name ≤ 60 chars
  createdAt, updatedAt,           // ms epoch
  settings: { autosaveEnabled: true, autosaveMinutes: 5 },  // per-project (1..60 min)
  canvas: { width: 64..4096, height: 64..4096, background: '#rrggbb' },
  nodes: [ /* node schema above */ ] }
```

Scripts are stored **separately** (`scripts` store) as `{ projectId, scripts: [...] }`;
metadata/thumbnails in `meta` as `{ id, name, createdAt, updatedAt, lastOpenedAt,
nodeCount, thumbnail }`.

## 3. Storage layout (`core/storage.js` — DB `tde-engine` v1)

| Store | keyPath | Content |
| --- | --- | --- |
| `meta` | `id` | Project index entries + thumbnails |
| `projects` | `id` | Project documents (§2) |
| `scripts` | `projectId` | `{ projectId, scripts: Script[] }` |
| `assets` | `id` | Asset records: `{ id:'asst_*', projectId, name, ext, mime, size, w, h, hash, createdAt, origin }` |
| `blobs` | `hash` | `{ hash (SHA-256 hex), mime, bytes: Uint8Array }` — content-addressed, shared |
| `kv` | `k` | `{ k, v }` — `migrated.v2` marker, `projectDir` folder handle |

`blobs.bytes` is stored as `Uint8Array` (universally structured-cloneable across
WebViews); `getBlob(hash)` converts to a `Blob` with the stored mime on read.
Backend constants: `backendName` = `'indexeddb'` or `'memory'` (session fallback).

## 4. Asset system (`core/assets.js`)

- Reference format: `res://Assets/<exact filename with extension>` (`makeRef`/`refName`).
- Accepted imports: `image/png`, `image/jpeg`, `image/webp` (files .png/.jpg/.jpeg/.webp).
- Import pipeline: read bytes → decode probe (best-effort, 1.5 s timeout) → downscale to
  1024 px long edge if needed (PNG stays PNG, JPEG re-encoded q0.85) → SHA-256 hash
  (WebCrypto; FNV-1a fallback if unavailable) → unique name (`a.png` taken → `a-2.png`) →
  `putAsset` (row + bytes; dedupe is implicit by hash).
- `replaceAsset`: keeps asset id/name (references stay valid), swaps hash/mime/size; if
  the new content duplicates an existing asset, reuses that hash and removes the extra row.
- `removeUnusedAsset`: refuses when `scanProjectRefs(project)` counts > 0 for the
  reference; scan covers image `node.src`, resource `var` values, and
  preload/load `ref` fields. Deletion is always user-initiated.

## 5. Visual scripting model (`core/scripts.js`)

**Script:**
```js
{ id:'scr_*', name: '≤60 chars', targetNodeId: 'node_*'|null, blocks: Block[] }
```

**Block registry (`BLOCK_DEFS`, category · placement):**

| Block | Category | Container | Payload fields |
| --- | --- | --- | --- |
| `extend` | function | yes (mandatory first) | children = declarations (var only) |
| `func_iniciar` | function | yes | children |
| `func_custom` | function | yes | `name` (identifier), `params` (comma names) |
| `var` | content | no | `name`, `vtype`, `value`, `ann:{see,atload}` |
| `var_set` | content | no | `name`, `expr` |
| `var_modify` | content | no | `name`, `op` (+−×÷), `expr` |
| `if` / `elif` | content | yes | `cond` (expr), children |
| `else` | content | yes | children |
| `return` | content | no | `expr` or null |
| `preload` / `load` | content | no | `target` (resource var), `ref` |
| `node_getpos` | content | no | `axis` ('x'/'y'), `into` (var) |
| `node_setpos` | content | no | `x`, `y` (exprs) |
| `node_getrot` | content | no | `into` |
| `node_setrot` | content | no | `deg` (expr) |
| `node_getprop` / `node_setprop` | content | no | `prop`, `into`/`expr` |
| `connect` | content | no | `signal` ('pulsar'/'alternar'), `target` |

**Variable types:** `int`, `float`, `string`, `bool`, `resource` (`VAR_TYPES`).
Validation: `isIntStr`, `isFloatStr`, `isBoolStr`, `validateVarValue(vtype, value,
assetNames?)`. Legacy var blocks without `vtype` infer it via `inferVarType` (int →
float → bool → string). New typed blocks start at neutral values (`0`, `0`, `true`, `''`,
`''`) so a fresh block is valid.

**Annotations (`ANNOTATIONS`):** `see` (expose in Properties → SCRIPT VARIABLES),
`atload` (initialize at node ready). Optional toggles; stored as `ann:{see:bool,atload:bool}`.

**Expression model (one operation level):**
```js
{k:'lit',  t:'int'|'float'|'string'|'bool', v:'<string value>'}
{k:'var',  name}
{k:'res',  ref:'res://Assets/…', mode:'preload'|'load'}
{k:'op',   op:'+'|'-'|'*'|'/'|'=='|'!='|'<'|'<='|'>'|'>='|'and'|'or', a:[expr, expr]}
```
`exprType` infers types statically (comparisons/logic → bool; arithmetic → int/float by
operands, `/` → float); `assignable(from,to)` allows same-type + int→float widening +
`unknown`. `validateExpr` checks literal syntax, identifier validity, asset existence.

**Signals (`SIGNALS`):** `pulsar` → button; `alternar` → button, control.
**Node property whitelist (`NODE_PROPS`):** x(int), y(int), rot(float), w(int), h(int) for
all node types; text/color/textColor (string) for button only.

**Limits:** scripts ≤ 50/project · blocks ≤ 300/script · nesting depth ≤ 4 ·
children ≤ 100 per container.

**Validation:** `validateScript(script, project, {assetNames})` →
`[{blockId|null, message}]`. Covers: extend-first/single, assignment existence, content
must sit in a function (or extend declarations), declaration-area purity, duplicate var
names, typed-value validity, set/modify type compatibility, if/elif/else chain order,
return placement, preload/load target+asset, node-op property/node-type compatibility,
connect signal compatibility + target.

## 6. Events

Global `bus`: `projects:changed`, `storage:ready`, `settings:changed`, `assets:changed`.
Editor `busE`: `np:changed` `{kind:'add'|'update'|'remove'|'canvas'|'reload', id?, node?,
patch?}` · `sel:changed` `{id}` · `dirty:changed` `{dirty}` · `mode:changed` `{mode}` ·
`save:state` `{phase:'saving'|'saved'|'failed', at, error, autosaveEnabled}` ·
`hist:changed` `{canUndo, canRedo}` · `tool:changed` `{tool}` · `proj:changed`
`{name}` or `{settings}` · `scripts:changed` `{source?}` (`'edit'` = emitted by the
script workspace for its own edits) · `prefs:changed`.

## 7. Autosave & save pipeline (`editor.js`)

- Manual save: `renderThumbnail` → `saveProject` → folder mirror (best-effort, async,
  never blocks) → `save:state` events (`saving` → `saved`/`failed`); in-flight guard
  (`state.saving`).
- Autosave: `setInterval` 30 s tick; runs when not exiting/saving, autosave enabled in
  project settings, dirty, and ≥ N minutes (default 5, range 1–60) since the last attempt;
  failed autosaves keep the dirty flag (next tick retries). Timer cleared in `destroy`.

## 8. UI conventions

- Screens: `.screen` containers; exactly one mounted (router). Modals `.mo` (z70);
  popovers `.pop` (z80); toasts (z90); full-screen layers: preview `.pv-root` (z60),
  script editor `.se-overlay` (z65), block library `.blklib` and assets browser `.aslib`
  (z85). Editor node elements: `.vp-node.t-<type>`; Control content `.vp-ctrl` is
  invisible; editor-only selection guide `.vp-node.t-control.sel` (dashed 1.5px).
- Escape layering: the script editor yields Escape to anything in
  `.blklib, .aslib, .mo, .pop` before closing itself.
- Version chip: "Alpha 0.3.8" (`menu.js`, `about.js`); CI artifact
  `TheDarkEnginer-alpha-0.3.8-debug-apk`.

## 9. CI pipeline (`build.yml`) — verified steps

Checkout → Node 20 → JDK 17 → inline Android SDK prepare → generate Capacitor 6 wrapper
(in CI only) → copy `index.html`/`src` into wrapper `www/` → esbuild classic bundle
`--target=chrome58` (hard build failure on newer syntax) + patch module tag →
`cap add/copy android` → icons/splash via `@capacitor/assets` (`continue-on-error`) →
`gradlew assembleDebug` → artifact `TheDarkEnginer-alpha-0.3.8-debug-apk` → GitHub
Release on main pushes.
