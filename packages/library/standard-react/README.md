# @retikz/standard-react

React JSX authoring bindings for `@retikz/standard`, organized across five subpaths:

- `@retikz/standard-react/shape`: `Rectangle`, `Circle`, `Ellipse`, `Polygon`, `Star`, `Arc`, `Sector`
- `@retikz/standard-react/ribbon`: `Ribbon`
- `@retikz/standard-react/presentation`: `Grid`, `Axes`, `Surface`, `Legend` (with `LegendTitle`, `LegendItem`, `LegendRamp`, `LegendTick`)
- `@retikz/standard-react/collection`: `Array`, `Map`, `Matrix`, `Stack`, `Queue`, `Chain`, `Tree`
- `@retikz/standard-react/block`: `Block`, `BlockHeader`, `BlockContent`, `BlockFooter`, `BlockSection`, `BlockField`, and built-in code entity components (`ObjectBlock`, `ClassBlock`, `FunctionBlock`, etc.)

## Install

```bash
pnpm add @retikz/standard-react @retikz/react react react-dom
```

This package is ESM-only and requires Node.js 22.12 or newer.
本包仅发布 ES modules，要求 Node.js 22.12 或更高版本。

```tsx
import { Layout, Node } from '@retikz/react';
import { Surface } from '@retikz/standard-react/presentation';

<Layout>
  <Surface id="contract/surface" padding={12} border={{ stroke: 'currentColor' }}>
    <Node position={[0, 0]}>defineXxx()</Node>
  </Surface>
</Layout>;
```

Components register definitions only for the current `Layout`; importing this package does not create global state.

See the [Standard documentation](https://pionpill.github.io/retikz/library/standard) for complete examples.
