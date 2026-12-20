# @retikz/standard-vanilla

Framework-free Vanilla Input bindings for `@retikz/standard`, organized across four subpaths:

- `@retikz/standard-vanilla/shape`: `shape` (`shape.rectangle`, `shape.circle`, `shape.ellipse`, `shape.polygon`, `shape.star`, `shape.arc`, `shape.sector`)
- `@retikz/standard-vanilla/presentation`: `grid`, `axes`, `legend`, `surface`
- `@retikz/standard-vanilla/collection`: `array`, `map`, `matrix`, `stack`, `queue`, `chain`, `tree`
- `@retikz/standard-vanilla/block`: `block`, `blockHeader`, `blockContent`, `blockFooter`, `blockSection`, `blockField`, and built-in code entity builders (`objectBlock`, `classBlock`, `functionBlock`, etc.)

## Install

```bash
pnpm add @retikz/standard-vanilla @retikz/vanilla
```

This package is ESM-only and requires Node.js 22.12 or newer.
本包仅发布 ES modules，要求 Node.js 22.12 或更高版本。

```ts
import { surface } from '@retikz/standard-vanilla/presentation';

const panel = surface({
  padding: 12,
  border: { stroke: 'currentColor' },
  child: { type: 'node', position: [0, 0], text: 'defineXxx()' },
});
```

Each builder returns an `InputEmbed` that automatically contributes the required `@retikz/standard` provider graph during `normalizeScene`, without global registration.

See the [Standard documentation](https://pionpill.github.io/retikz/library/standard) for complete examples.
