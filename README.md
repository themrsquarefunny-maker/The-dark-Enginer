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
- **Editor Alpha 0.1** — Godot-inspired horizontal layout: top navigation bar (back, save, undo/redo, play/stop, workspace selector, project settings, exit), node panel (hierarchy, add/delete, inspector) and an editable viewport with selection, move and resize.
- **Node system** — the first supported type is `Image`; the node-type registry (`src/core/project.js`) is the extension point for future types.

Source layout: `src/core` (headless model, storage, history, settings), `src/ui` (shared components), `src/apps` (menu, library, editor).
