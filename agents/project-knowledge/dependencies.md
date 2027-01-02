# Dependencies

> **Owner:** `project-documentation`. Verified against commit `c977daf`.

## 1. Runtime dependencies (the shipped app)

**None.** The application is dependency-free vanilla JavaScript (ES modules) — no
framework, no runtime npm packages, no network calls at runtime. This is a recorded
design decision (`decisions.md`, Alpha 0.1). UI, state, persistence and validation are
all in-repo code (`src/**`).

## 2. Platform / browser API dependencies (feature-detected or guarded)

| API | Used by | Fallback when missing |
| --- | --- | --- |
| IndexedDB | `core/storage.js` | In-memory session backend + honest UI warnings (`backendName`) |
| WebCrypto `subtle.digest('SHA-256')` | `core/storage.js` (`hashBytes`) | FNV-1a fallback hash (namespaced `fnv_`) |
| File System Access (`showDirectoryPicker`, handles, `createWritable`) | `core/storage.js`, `apps/settings.js` | Feature-detected (`folderSupported`); truthful in-app-storage fallback text |
| `navigator.storage.estimate/persist` | `core/storage.js` (`storageEstimate`, `requestPersistentStorage`) | Graceful nulls / `false` |
| Blob, `URL.createObjectURL` | `core/assets.js` (editor image rendering) | Missing refs render as empty placeholders (guarded resolution) |
| Canvas 2D | `thumbnail.js`, `core/assets.js` downscale | Null-thumbnail path (guarded `getContext`); downscale skipped |
| `localStorage` | tiny app settings (`core/settings.js`) + legacy-format data (read-only for migration) | In-memory map fallback (`localStorageAvailable`) |
| ES2020-era JS | everywhere | CI machine-checks `--target=chrome58` so the APK runs on old Android System WebViews |

Legacy **`onbeforeunload`** and keyboard listeners are cleaned up in `editor.destroy`.

## 3. Build / CI toolchain (`.github/workflows/build.yml`)

- GitHub Actions runners: `ubuntu-latest`.
- Node 20 (`actions/setup-node@v4`), JDK 17 (`actions/setup-java@v5`).
- Android SDK: prepared **inline** (cmdline-tools download) — deliberately not via
  `android-actions/setup-android` (historical reliability, see `decisions.md`).
- Capacitor **6** — installed only inside the CI-generated `wrapper/` (never committed).
- esbuild — bundle to a single classic script, `--target=chrome58` (build fails on newer
  syntax; module tag patched out of `index.html`).
- `@capacitor/assets@3` — launcher icon/splash generation from `assets/`
  (`continue-on-error: true`).
- Gradle (from the Capacitor-scaffolded Android project) — `assembleDebug`.
- CI has **no test step**: it verifies buildability only. Feature verification is external
  (below) plus user device testing.

## 4. Verification bench (external — NOT committed)

The eight suites are run in an ephemeral sandbox workspace, recreated per session
(recorded in ISSUE-004; committing them awaits user decision U2):

- Tooling: `esbuild` (bundle), `jsdom` (DOM), `fake-indexeddb` (+`fake-indexeddb/auto`
  shim injected via `beforeParse`).
- Pattern: bundle `src/main.js` with esbuild into one classic script; JSDOM at
  `https://localhost/` with `runScripts:'dangerously'`; inject production CSS from
  `src/styles/screens.css` for computed-style assertions; seed legacy localStorage data;
  share the node-realm `indexedDB`/`IDBKeyRange` into the window; `window.eval(bundle)`.
- Suites: boot-test, editor-test, fullscreen-test (0.3.6 computed styles), alpha35-test
  (0.3.5 workflow), hierarchy-test (0.3.7), storage-test (migration/dedupe/deletion),
  variables-test (typed vars/assets/@see), autosave-test (real-time ~96 s timing).
- Known bench quirks: no `canvas.getContext` (guarded in app), no real object URLs
  (img `src` stays unset in assertions), `setInterval` keeps the node process alive
  (suites `process.exit`), fake-indexeddb opens must mirror the app schema
  (create-if-missing is idempotent at the same version).

## 5. Reverse constraints (what depends on these dependencies)

- Upgrading the WebView floor (chrome58) requires re-testing every gesture/overlay path.
- Changing the storage schema requires a `DB_VERSION` bump + migration policy
  (`decisions.md`: migrations reversible, never auto-delete).
- Any new platform API must follow the established pattern: feature-detect, guard, and
  report honestly in the UI.
