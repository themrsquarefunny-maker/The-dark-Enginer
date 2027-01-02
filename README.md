# The Dark Enginer

The Dark Enginer is an experimental game engine project focused on creating a powerful, flexible, lightweight and optimized development environment.

Its main goal is to provide an accessible game creation experience through a Visual Scripting system, allowing developers to build game logic using interconnected blocks without requiring traditional programming.

In the future, the engine will also feature its own programming language, designed specifically for The Dark Engine, offering a second way to create and control game systems.

🎯 Project Goals

- Visual Scripting: A flexible block-based programming environment.
- Performance: Efficient resource usage and optimized execution.
- Custom Programming Language: A future native scripting language designed for the engine.
- Modular Architecture: Systems designed to be maintainable and expandable.
- Developer Experience: An organized and accessible workflow for creating games.

🚧 Development Status

The Dark Engine is currently in its early development and planning stage.

The initial priority is establishing the engine's architecture, development standards, performance principles and Visual Scripting foundation before moving on to more advanced features.

🔮 Future Vision

The long-term vision is to build an independent game engine with its own development ecosystem, combining visual programming, a custom scripting language and an optimized runtime.

Built from the ground up, one system at a time.

## 🖥️ Interface — Alpha 0.1 (web)

The first functional interface is implemented as a lightweight web app in
vanilla ES modules — no build step, no runtime dependencies, no network calls.

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

- **Main menu** — logo, Create Project, Recent Projects, Project Library, Settings, About, Exit.
- **Project library** — cards with thumbnail, name and modification info; play, edit, rename, duplicate, delete (with confirmation), search and sorting; projects persist in browser local storage.
- **Editor Alpha 0.3.5** — Godot-inspired horizontal layout with a deduplicated top bar (back · save · workspace selector · project/editor settings), an editing toolbar (navigate, select, move, scale with keep-ratio, rotate with live degrees) and a **three-section panel**: Nodes (hierarchy + add/delete), Scripts (visual script list) and Properties (type-aware grouped inspector). Tap-vs-drag input separation means selecting never moves or pans the canvas.
- **Node hierarchy (Alpha 0.3.7)** — **Control** is now a true UI **container node** (Godot-inspired): it organizes, contains and manages child UI nodes. It renders **no rectangle/background of its own** — it is invisible in the running project, and in the editor its boundaries appear only as a dashed selection guide while selected. Nodes can be nested (Main → Control → Buttons → Control → …) from the node's row (**Add child node**) or re-parented (**Move under…**, with cycle protection and no visual jump: the node keeps its absolute position). Children live in the **parent's coordinate system**: moving or resizing a parent carries its children along, dragging/clamping respects parent bounds, and **deleting a parent re-attaches its children one level up without any visual disconnect** (undoable). Containers expose **minimum width/height** in Properties; anchors/offset layouts are intentionally not part of this alpha — free placement only.
- **Node system** — three node types: **Image** (created empty; import/replace/remove the image from Properties), **Control** (UI container — layout area only, no decorative color properties) and **Button** (text + colors, can live inside a Control). Properties show only the properties each type supports.
- **Game Preview** — dedicated panel with session clock (play/pause/resume/restart/stop), resizable window, orientation and fit/fill/stretch scaling modes, and fullscreen where the platform supports it (honest fallback otherwise).
- **Full-screen Script Editor** — opening a script opens a dedicated full-screen workspace above the editor layout (not a panel view), with a fixed toolbar (name, back, Add Block, validation status) and a single vertically scrollable blocks area with visible scrollbar.
- **Storage & autosave (Alpha 0.3.8)** — projects, scripts, metadata and assets live in **IndexedDB** in logically separated stores; legacy localStorage projects are **migrated once at boot** (the original keys are never touched, so migration is reversible) and embedded base64 images are extracted into a **content-addressed, deduplicated asset store** — identical files are stored exactly once, shared across projects. This replaces the old "Storage is full" behavior: the real cause was the ~5 MB localStorage cap filled by base64 image data, not the device running out of space. **Autosave** (default on, every 5 minutes) saves only when the project changed, never interrupts editing, keeps the last valid saved version on failure, and reports its state in the editor top bar (`Saving…` / `Saved HH:MM` / `Save failed`); manual **Save** (Ctrl+S) stays available. Settings screen shows honest usage numbers, a best-effort **persistent storage** request, and — where the browser supports the File System Access API — an optional **project folder** that every save mirrors to as plain `project.json` + `Assets/` files (with an honest in-app-storage fallback where folder access doesn't exist).
- **Assets system (Alpha 0.3.8)** — a full-screen **Assets browser** imports/browses/replaces/removes **PNG, JPG, JPEG and WEBP** resources with exact filenames and extensions. Asset references are stable `res://Assets/<filename>` paths; missing assets are detected and reported; in-use assets cannot be removed (usage scan across nodes, variables and blocks), and removal is always user-initiated.
- **Visual Scripting (editing only)** — scripts are assigned to nodes via **Properties → SCRIPT DEL NODO**; the mandatory **Extend Node** block automatically reflects the assigned node's type and cannot be edited or deleted. Blocks are added through a **full-screen block library** with search and compatibility explanations. **Alpha 0.3.8** adds: **typed variables** (`var name: int | float | string | bool | resource = value` with per-type editors and type validation), the optional **@see** annotation (exposes the variable in the node's Properties → **SCRIPT VARIABLES** section with two-way sync) and **@atload** (marks it for initialization at node ready), conditional blocks (**if / elif / else** with real nesting), **set / modify variable**, arithmetic · comparison · boolean operations (structured expression editors — users never type syntax), **return** (custom functions only), **preload() / load()** resource assignments through the assets browser, and **node operations** (read/change position, rotation and supported properties). Centralized validation covers names, types, values, annotations, resource references, function placement, block nesting and missing assets. **Nothing executes yet** — runtime support arrives in a future alpha, and these blocks are data for the visual editor only.

Source layout: `src/core` (headless model, storage, history, settings), `src/ui` (shared components), `src/apps` (menu, library, editor).

## 📱 Android APK

`.github/workflows/build.yml` packages the app into a functional, installable debug APK on every push (GitHub Actions):

1. Generates a Capacitor 6 wrapper in CI (`wrapper/` is never committed — the repo stays dependency-free).
2. Bundles the app with esbuild into a single classic script (`target=chrome58`) so the APK runs on older Android System WebViews — no ES-module support required; a boot-error shim in `index.html` surfaces any startup failure on screen instead of a black screen.
3. Generates launcher icons and splash from `assets/icon.svg` / `assets/splash.svg`.
3. Assembles `TheDarkEnginer-alpha-0.1-debug.apk` and uploads it as a workflow artifact; pushes to `main` also publish it in a GitHub Release.

To install: download the APK on an Android device, allow *Install unknown apps* for your file manager, then open the APK. Projects are stored locally inside the app (WebView DOM storage). To build locally instead: install Node 20 + JDK 17 + the Android SDK, then follow the same steps as the workflow (Capacitor add/copy + `./gradlew assembleDebug`).

