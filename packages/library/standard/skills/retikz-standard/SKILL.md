---
name: retikz-standard
description: Draw measured outlines, grids, axes, legends, data structures, branching sequences and structured cards. 几何、坐标、图例、集合、树、流程、卡片与代码实体。
---

# Standard drawings

Supply dimensions, data or named fields. Let each component build its own geometry, labels and connections. Place **whole** components; skip unrequested decoration. The CLI registers them already.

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

Use `at` for a grid, axes, legend, surface, data structure or whole card. These accept `position` directly. For outlines use their own geometric coordinates. Write `JSON.stringify(scene)` as UTF-8. Omit viewBox for automatic bounds. Use only the matching recipe:

- [Outlines](references/shapes.md): dimensions → rectangle, circle, ellipse, polygon, star, arc, sector.
- [Guides](references/presentation.md): spacing → grid, axes; samples → legend; one framed child → surface.
- [Collections](references/collections.md): JSON → array, map, matrix, queue, stack; branches → tree, chain.
- [Cards](references/cards.md): record → block with header, sections, aligned fields and footer.
- [Code](references/entities.md): declarations and values → ready-made entity cards.

Start with the recipe's defaults. When no style is specified, avoid custom fonts, colors and per-item settings. Render first rather than querying every optional field. Check the result; make any fixes in the JSON and render again, never edit generated SVG. For a missing field query its owner, e.g. `retikz schema standard arc --path close --json`. [Names](manifest.json) · [Non-CLI hosts](references/host.md).
