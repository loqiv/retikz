---
name: retikz-standard
description: Draw measured outlines, variable-width ribbons, grids, axes, legends, data structures, branching sequences and structured cards. 几何、流带、坐标、图例、集合、树、流程、卡片与代码实体。
---

# Standard drawings

Supply dimensions, data or named fields; let components compute geometry, labels and edges. CLI registers all components automatically.

```js
const part = (type, props) => ({ namespace: 'standard', type, ...props });
const at = (x, y, child) => ({ ...child, position: [x, y] });
const scene = {
  type: 'scene',
  version: 1,
  viewBox: { x: 0, y: 0, width: 300, height: 100 },
  children: [at(20, 24, part('array', { data: [7, 4, 2], index: { start: 1 } }))],
};
```

Use `at` for grids, axes, legends, surfaces, collections and cards. Outlines and ribbons use their own coordinates. Omit `viewBox` for auto bounds. Read **only** the matching reference(s) in one turn (skip `manifest.json` and `examples/*.json`):

- [Outlines](references/shapes.md): rectangle, circle, ellipse, polygon, star, arc, sector.
- [Ribbons](references/ribbon.md) for flow bands, chords and tapered arrows.
- [Guides](references/presentation.md): grid, axes, legend, surface.
- [Collections](references/collections.md): array, map, matrix, queue, stack, tree, chain.
- [Cards](references/cards.md): custom record/manifest cards → generic `block` with header, sections, fields and footer.
- [Code](references/entities.md): code declarations and values → prefer ready-made entity cards (`packageBlock`, `moduleBlock`, `typeBlock`, `classBlock`, `functionBlock`, `objectBlock`, `instanceBlock`, `logicBlock`) over generic `block`.

Render directly from the recipe; query `retikz schema` (e.g. `retikz schema standard arc --path closed --json`) only on validation errors or missing fields. [Non-CLI hosts](references/host.md).
