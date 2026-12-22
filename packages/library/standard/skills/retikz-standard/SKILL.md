---
name: retikz-standard
description: Draw measured shapes, coordinate grids, axes, legends, framed artwork, data structures, branching sequences and structured cards in Retikz JSON. 几何、坐标、图例、集合、树、流程、卡片与代码实体。
---

# Draw with Standard

Use these composites as children of a Core scene or scope. The installed CLI registers them. In a JS generator, make plain objects; no package imports or per-component setup:

```js
const part = (type, props) => ({ namespace: 'standard', type, ...props });
const at = (x, y, child) => ({ type: 'scope', transforms: [{ kind: 'translate', x, y }], children: [child] });
```

Use the recipe for your drawing. It includes working field names; **render directly** when those suffice. Do not preflight each component with schema or expand a whole family. See an example only if you need a complete scene.

- **Measured outlines**: `part('polygon',{center:[80,90],sides:8,sideLength:24,rotate:0,style:{stroke:'#17425b'}})`. Use rectangle, circle, ellipse, polygon, star, arc or sector for geometry without a node box. [Dimensions, rotation and closure](references/shapes.md) · [Example](examples/outlines.json)
- **Guides and keys**: `part('grid',{bounds:{start:[0,0],end:[320,160]},line:{spacing:20,major:{every:4}}})` draws lines, not a layout container. Use axes for scales, legend for samples or a ramp, surface to frame one child. On dense plots, draw names and numbers last with opaque backings. [Ticks, legends and frames](references/presentation.md) · [Example](examples/guides.json)
- **Data structures**: `at(20,40,part('array',{items:['x','y'],index:{start:1}}))`. Use map for key/value rows, matrix for rectangular data, stack or queue with `arrow:true` for operation ends, chain for sequences that split and rejoin, tree for ordered descendants. [Cell sizing, order and branching](references/collections.md) · [Example](examples/collections.json)
- **Cards**: `part('block',{children:[part('blockSection',{title:'Batch',children:[part('blockField',{label:'Lot',value:'K7'})]})]})`. For illustrated panels, put the art inside the block. Use the [ready-made card with clipped artwork and aligned fields](references/cards.md) · [Example](examples/cards.json)
- **Code diagrams**: `part('functionBlock',{name:'trim',params:[{name:'s',type:'string'}],returns:'string'})`. Also objectBlock, typeBlock, classBlock, instanceBlock, logicBlock, packageBlock and moduleBlock. [Members, signatures and sections](references/entities.md)

Use `retikz-core` for free paths, connectors, text and scene export. Keep placements local; a drawing's visual bounds may extend beyond its origin. Use one generator for repeated content. Write compact UTF-8 JSON, render and inspect text, clipping, anchors and dimensions. In scripted checks report discrepancies, not the entire SVG or lists of matching elements.

Missing an option? Query its owner with `--path`. One path (`retikz schema standard arc --path close --json`) returns `data.schema`; several (`--path "layout,index"` on array) return `data.paths`. For unknown keys inspect the nearest parent. Use compact JSON if filtering in the shell. Query Core children on their own types. See the [catalog](manifest.json) for exact names. [JavaScript registration and custom cards](references/host.md) are for hosts, not CLI input.
