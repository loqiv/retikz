# @retikz/standard

`@retikz/standard` provides Retikz's official, framework-agnostic Tier 2 drawing composites. Its JSON-serializable inputs lower through `@retikz/core`'s composite registry to ordinary Core IR.

Subpath entries:

- `@retikz/standard`: shared namespace constant and `RetikzStandardError`
- `@retikz/standard/shape`: `Rectangle`, `Circle`, `Ellipse`, `Polygon`, `Star`, `Arc`, `Sector`
- `@retikz/standard/ribbon`: `Ribbon`
- `@retikz/standard/presentation`: `Grid`, `Axes`, `Legend`, `Surface`
- `@retikz/standard/collection`: `Array`, `Map`, `Matrix`, `Stack`, `Queue`, `Chain`, `Tree`
- `@retikz/standard/block`: `Block`, `Block*` structural parts, built-in code entities (`ObjectBlock`, `TypeBlock`, `ClassBlock`, `InstanceBlock`, `FunctionBlock`, `LogicBlock`, `PackageBlock`, `ModuleBlock`), and `defineCodeBlock`

## CLI

The [Standard Skill](skills/retikz-standard/SKILL.md) covers JSON authoring. The Retikz CLI loads the built-in components for validation and rendering. Run `retikz schema standard` to list their inputs. Custom definitions require a JavaScript host.

## Install

```bash
pnpm add @retikz/standard @retikz/core
```

This package is ESM-only and requires Node.js 22.12 or newer.
本包仅发布 ES modules，要求 Node.js 22.12 或更高版本。

```ts
import { createGrid, gridDefinition } from '@retikz/standard/presentation';
```

Imports do not mutate a global registry. Pass the selected `Definition` or `*ProviderContribution` values explicitly through Core compile options.

Optional node shapes, arrows, boundaries, marks, clips, patterns, and animation presets are provided by `@retikz/extension`.

See the [Standard documentation](https://pionpill.github.io/retikz/library/standard) for components, persisted IR, and direct-definition loading examples.
