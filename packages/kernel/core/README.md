# @retikz/core

Framework-agnostic core of [retikz](https://pionpill.github.io/retikz/) — a TikZ-inspired diagramming library. Provides the zod-typed **IR**, atomic resolution, layout, and emission stages, geometry helpers, and the provider registries used by core compilation. Runtime dependencies are `@retikz/foundation`, `@retikz/math`, and `zod`; IR remains 100% JSON-serializable.

零框架核心：retikz 的中间表示（IR）、原子解析、布局与图元生成阶段、几何工具与 core 编译期 provider 注册面。**零 React、零 DOM**，运行时依赖为 `@retikz/foundation`、`@retikz/math` 与 `zod`，IR 100% 可 JSON 序列化。

## Drawing with the CLI

Start with the [Core Skill](skills/retikz-core/SKILL.md) for a complete JSON scene, common fields and export commands. From your project, open `node_modules/@retikz/core/skills/retikz-core/SKILL.md` and adapt the example before querying individual fields. The installed CLI (`./node_modules/.bin/retikz`, PowerShell: `.\node_modules\.bin\retikz.cmd`) works without pnpm or Corepack.

## Install

```bash
pnpm add @retikz/core @retikz/reconciler
```

This package is ESM-only and requires Node.js 22.12.0 or newer.
本包仅发布 ES modules，要求 Node.js 22.12.0 或更高版本。

## Usage

`@retikz/core` is renderer-agnostic: it supplies drawing contracts and atomic compilation products. `@retikz/reconciler` assembles these into a serializable `Scene` and typed artifacts. A backend (`@retikz/render`) or runtime (`@retikz/react` / `@retikz/vanilla`) then renders the Scene.

```ts
import type { IRScene } from '@retikz/core';
import { SceneReconciler } from '@retikz/reconciler';

const ir: IRScene = {
  version: 1,
  type: 'scene',
  children: [{ type: 'node', id: 'a', position: [0, 0], text: 'A' }],
};

const reconciler = new SceneReconciler({}, { shouldCaptureArtifacts: true });
try {
  const { scene, artifacts } = reconciler.mount(ir).compilation.result;
  // Pass drawing providers and host options through SceneReconciler's first argument
  // hand `scene` to @retikz/render/svg, @retikz/render/canvas, or a runtime
  // `artifacts` is omitted by default unless `shouldCaptureArtifacts: true` is enabled
  console.log(scene, artifacts);
} finally {
  reconciler.dispose();
}
```

If you prefer authoring shorthands (`scene`, `node`, `path`, `compileToScene`), also install `@retikz/vanilla`. Most users consume core indirectly through [`@retikz/react`](https://www.npmjs.com/package/@retikz/react) or [`@retikz/vanilla`](https://www.npmjs.com/package/@retikz/vanilla). Use core directly when you build IR programmatically, persist/transport scenes, or write a custom renderer.

## Exports

- Atomic stages: `resolveNode`, `compileNode`, `projectNodeGeometry`, `resolveCoordinate`, `compileCoordinate`, `compilePath`, and `compileScope`
- The `SceneReconciler` compilation entry and result types are exported by `@retikz/reconciler`
- `calculateLayoutFromBounds` — axis-aligned bounds → `BoundsRect`; `fallbackMeasurer` — dependency-free default `TextMeasurer`
- Layout-aware composite authoring (callback-local methods on `CompositeLayoutContext` and `CompositeOutputContext`, not root barrel exports) — `tryLayoutChild(child, proposal, environment?)`, `getSlotSize(layout)`, and `tryMeasureVisualBounds(layout)` evaluate two-axis `minimum` / `natural` / `range` / `exact` proposals and return a resolved slot size, allocation/visual bounds, alignment guides, or an isolated failure; `placeChild(layout)` / `raise(failure)` commit or escalate callback-local decisions without adding runtime handles to IR or Scene
- Input IR zod schemas (`SceneSchema`, `NodeSchema`, `PathSchema`, `ScopeSchema`, …) + inferred IR types; renderer-agnostic output `Scene` / `ScenePrimitive` contracts
- Authoring parsers `parseWay` / `parseTargetSugar` are provided by `@retikz/vanilla`; Core consumes their structured IR output
- `rect` / `polar` — Core geometry helpers; general geometry calculations are provided by `@retikz/math`
- Provider registries and definition helpers for `shapes`, `boundaries`, `clips`, `arrows`, `marks`, `patterns`, `paths`, and `composites`
- `resolveShapeRegistry`, `resolveBoundaryRegistry`, `resolveClipRegistry`, `resolveArrowRegistry`, `resolveMarkRegistry`, `resolvePatternRegistry`, and `resolvePathRegistry` combine built-in and custom definitions; optional kinds such as Ribbon come from `@retikz/extension` and are injected through `paths` or a provider contribution

## Docs

<https://pionpill.github.io/retikz/>

## License

MIT
