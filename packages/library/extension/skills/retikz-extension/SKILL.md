---
name: retikz-extension
description: Draw specialized Retikz nodes, connection ports, arrows, path marks, clipped patterns and variable-width ribbons. Translate animation presets into JSON tracks. Use with Retikz Core scenes. 扩展形状、连接面、箭头、路径标记、裁剪、填充图案、流带与动画。
---

# Extension drawing recipes

Use a Core scene: `{"type":"scene","version":1,"children":[…]}`. The matching Retikz CLI registers the definitions below automatically for `validate` and `render`. No plugin flag, imports or extra scene namespace. If missing, check `retikz doctor --json` for `extension` and its version. An npm install alone does **not** register definitions in your own host.

Choose the field by what should change. The fragments below go **on** the indicated element, not inside `style` unless shown.

- **Node outline**: `"shape":{"type":"star","params":{"points":5,"innerRadius":12,"outerRadius":26}}`. Also contour, cross, sector, trapezoid, parallelogram, hexagon, cylinder and ellipticCapsule. **Connection point only**: add `"boundary":{"type":"horizontalPorts","params":{"gap":4}}` and target `"to":{"id":"store"}`. [Shapes, anchors and nine boundaries](references/connections.md).
- **Path ends**: `"arrow":{"end":{"shape":"kite"}}`. **Along the path**: `"marks":[{"shape":"ticks","position":0.5,"params":{"count":2}}]`. [All arrowheads and marks](references/connections.md) · [connected nodes](examples/connections.json).
- **Crop a group**: on a scope, `"clip":{"kind":"circle","params":{"cx":60,"cy":60,"r":48}}`. **Repeat a texture**: on a node or path, `"style":{"fill":{"kind":"pattern","shape":"waves","size":12,"color":"#15576d"}}`. [Clip commands, holes and motifs](references/surfaces.md) · [animated star and patterned windows](examples/windows.json).
- **Vary a band's width**: on a path with open steps, `"kind":"ribbon","kindOptions":{"mode":"centerline","width":{"kind":"taper","start":24,"end":4}}`. For two authored edges use boundary mode **instead of** children. [Width, caps, labels and sampling](references/ribbons.md) · [both modes](examples/ribbons.json).
- **Animate**: put tracks in `animations`, never preset names or functions. [Seven recipes, JS host registration and custom profiles/caps](references/host.md). SVG can animate; PNG is static.

## Query only what is missing

Use `retikz schema extension` for the [catalog](manifest.json). Names are case-sensitive. For **params only**, append `-shape` or `-boundary` to the exact name. Use `-mark` only for oplus, otimes, asterisk, ticks, chevrons, halfCircle and breakMark. Other marks have no separate query or nonempty params. Batch related names, e.g. `retikz schema extension star-shape sidePorts-boundary`. Clips include the wrapper: `retikz schema extension path-clip --path params.commands`. For a band query `retikz schema extension ribbon-centerline --path "width,end"`. Use `--depth 0` for a full selected branch. Shared fields live in Core, e.g. `retikz schema core path --path "arrow,marks"`. Open names and JSON params still require a matching definition at compile time.

From a project with the matching package directly installed, try:

```bash
pnpm exec retikz render node_modules/@retikz/extension/skills/retikz-extension/examples/connections.json -o connections.svg --json
```

Use `retikz validate scene.json --json` for checks without export. On exit 3 inspect `errors`: fix the indicated provider's params, missing reference or geometry before rendering again. Do not bypass a failed provider by silently changing the requested shape.
