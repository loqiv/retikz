# Core host integrations

Provider names in JSON do not install implementations.

- **Custom definitions & registries**: define extensions with `defineShape`, `defineBoundary`, `defineClip`, `defineArrow`, `defineMark`, `definePattern`, `definePath`, `defineTheme`, and `defineComposite` from `@retikz/core`, then inject them through `SceneReconciler` compile options (e.g. `shapes`, `boundaries`, `clips`, `arrows`, `marks`, `patterns`, `paths`, `themeDefinitions`, `composites`) or `compileToScene(..., { compile: { ... } })` / `<Layout compile={{ ... }} />`. Built-in and custom registries resolve via `resolveShapeRegistry`, `resolvePathRegistry`, etc.; duplicate names throw `RetikzCoreError`.
- **Animation helpers**: `fadeIn`, `drawOn`, `scaleIn`, `slideIn`, `colorShift`, `cameraTo`, `loop`, and `stagger` build plain JSON `IRAnimationTrack` objects for application code (still serialized as standard JSON tracks in IR).
- **CLI limits**: `retikz render` and `validate` use providers registered by the CLI. Custom shapes, clips, themes, path kinds with `kindOptions` and namespaced composites not registered there require a host that supplies their definitions.
