# @retikz/extension

Optional Core capability definitions and presets for Retikz:

- **Node shapes**: `contour`, `cross`, `sector`, `star`, `trapezoid`, `parallelogram`, `hexagon`, `cylinder`, `ellipticCapsule`
- **Arrows**: `diamond`, `openDiamond`, `bar`, `crowFoot`, `straightBarb`, `kite`, `openKite`, `square`, `openSquare`
- **Boundaries & Marks**: node connection boundaries (`Node.boundary`) and path marks (`Path.marks`)
- **Clips & Patterns**: `pathClipDefinition` / `pathClipProvider` and repeatable fill `pattern` definitions
- **Ribbons**: `ribbon` paths from a centerline with a width profile and caps, or from two explicit paths (`mode: "boundary"`, `upper`, `lower`)
- **Animation presets**: `grow`, `growUp`, `pulse`, `spin`, `flash`, `blink`, `wiggle`

## CLI and Skill

The Retikz CLI registers these drawing definitions for validation and rendering. Run `retikz schema extension` to discover parameter queries. See the [Extension Skill](skills/retikz-extension/SKILL.md) for runnable JSON, animation tracks and host-only customizations.

## Install

```bash
pnpm add @retikz/extension @retikz/core
```

This package is ESM-only and requires Node.js 22.12 or newer.
本包仅发布 ES modules，要求 Node.js 22.12 或更高版本。

```ts
import { crossShapeDefinition, diamondArrowDefinition, pulse } from '@retikz/extension';
```

Pass the selected definitions explicitly to your drawing host's `shapes`, `arrows`, `boundaries`, `marks`, `clips`, `patterns`, or `paths` options. Importing this package does not mutate global state.

See the [Extension documentation](https://pionpill.github.io/retikz/library/extension) for the complete catalog and provider examples.
