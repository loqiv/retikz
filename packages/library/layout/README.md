# @retikz/layout

Host-independent layout composition for Retikz:

- `FlexLayout` for 1D flex distribution and wrapping
- `GridLayout` for 2D track-based grids
- `OverlayLayout` for layered and anchored composition
- `TrackLayout` for aligned track strips and legends
- `LayoutGuides` (`createLayoutGuides` / `layoutGuides`) for visual inspection of layout artifacts

The `@retikz/layout` root entry exports schemas, factories, definitions, providers, artifacts, shared layout vocabulary, and stable composition helpers for other Tier 2 packages.

## CLI

Use `retikz schema layout` to list input schemas. The CLI registers the four layout definitions for validation and rendering. Read the [Layout Skill](skills/retikz-layout/SKILL.md) for placement recipes or render the [nested scene](skills/retikz-layout/examples/showcase.json) with `retikz render showcase.json -o layout.svg` from its directory.

## Install

```bash
pnpm add @retikz/layout @retikz/core
```

This package is ESM-only and requires Node.js 22.12 or newer.
本包仅发布 ES modules，要求 Node.js 22.12 或更高版本。

```ts
import { createFlexLayout, flexLayoutDefinition } from '@retikz/layout';
```

See the [Layout documentation](https://pionpill.github.io/retikz/library/layout) for full guides and API references.
