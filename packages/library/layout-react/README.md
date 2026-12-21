# @retikz/layout-react

React JSX authoring for `@retikz/layout` with `FlexLayout`, `GridLayout`, `OverlayLayout`, `TrackLayout`, and their dedicated item/slot components (`FlexLayoutItem`, `GridLayoutItem`, `OverlayLayoutItem`, `TrackLayoutItem`, `TrackLayoutSlot`).

Item components belong to their matching container and do not take a `kind` prop; Vanilla and JSON IR retain their explicit `kind` discriminator.

## Install

```bash
pnpm add @retikz/layout-react @retikz/react react react-dom
```

This package is ESM-only and requires Node.js 22.12 or newer.
本包仅发布 ES modules，要求 Node.js 22.12 或更高版本。

```tsx
import { FlexLayout, FlexLayoutItem } from '@retikz/layout-react';
import { Layout, Node } from '@retikz/react';
```

See the [Layout documentation](https://pionpill.github.io/retikz/library/layout) for usage examples.
