---
name: retikz-extension
description: Draw specialized Retikz nodes, connection ports, arrows, path marks, clipped patterns and variable-width ribbons. Translate animation presets into JSON tracks. Use with Retikz Core scenes. 扩展形状、连接面、箭头、路径标记、裁剪、填充图案、流带与动画。
---

# Draw with Extension

The CLI registers Extension on Core elements. Start from the relevant host, add the fields below, then render. Only open a linked topic for a missing detail.

```js
const box = (x, y, width, height) => ({
  type: 'node',
  position: [x, y],
  layout: { padding: 0, minimumSize: { width, height } },
});
const line = (...points) => ({
  type: 'path',
  children: points.map((to, i) => ({ type: 'step', kind: i ? 'line' : 'move', to })),
  style: { stroke: '#234', strokeWidth: 2 },
});
```

## Geometry

- **Nodes**: `shape:'cylinder'` (also hexagon, cross, ellipticCapsule, parallelogram, trapezoid) or `shape:{type:'star',params:{points:5,innerRadius:12,outerRadius:26}}`. Contour and sector also require params. [Shape parameters and anchors](references/shapes.md)
- **Attachment**: to change only where a line lands, use e.g. `boundary:{type:'sidePorts',params:{count:2,sides:['left']}}` and `to:{id:'n'}` without an explicit anchor. [Port and boundary options](references/boundaries.md)
- **Path ends**: `arrow:{start:{shape:'bar'},end:{shape:'crowFoot'}}` for one-to-many; use kite for direction. Set both shapes on one path. [Example](examples/connections.json)
- **Along a path**: `marks:[{shape:'chevrons',position:0.25},{shape:'ticks',position:0.5,params:{count:2}}]`. Position is the fraction of distance from the start, orientation follows the tangent. Use `rotate:0` for page-upright glyphs (e.g. oplus); keep auto rotation for directional symbols. For bullseye, fill paints the center dot, so contrast it with the ground. For oplus, `params:{filled:true}` uses fill for the backing disk; stroke draws the plus. [All tips and marks](references/arrows-marks.md)
- **Sizing**: both tips and marks use multipliers. Divide the desired nominal length and width by the **path stroke width**. For a 24 × 24 box on an 8-wide path set `length:3,width:3`. Mark strokeWidth and spacing are **local** to the symbol and grow with its box. Try `strokeWidth:1` and default spacing for grouped strokes.
- **Bands**: path with style.fill, open steps and `kind:'ribbon',kindOptions:{mode:'centerline',width:{kind:'fixed',value:12}}`. Also taper, stops and profile. For authored edges use `kindOptions:{mode:'boundary',upper,lower}` with two same-direction step arrays instead of children. [Widths, caps, labels](references/ribbons.md) · [Examples](examples/ribbons.json)

## Surfaces and motion

- **Repeat a texture**: `style:{fill:{kind:'pattern',shape:'waves',size:24,stroke:'#123',strokeWidth:2,lineCap:'square',background:'#fff'}}`. Also bricks, honeycomb, triangles, chevron and crosses. Square caps extend strokes across tile seams. For checkerboard, staggeredDots and stars use fill instead of stroke. Scale size, radius and strokeWidth in proportion. A pattern fills the actual contour; no extra clip needed. [Motif sizing and paint](references/patterns.md)
- **Crop a group**: use a scope with `position:[x,y],clip:{kind:'circle',params:{cx:40,cy:40,r:32}}` in local coordinates. Also ellipse, polygon, path and compound. For translucent strokes use `style.opacity` with `{stroke:0.4}`. [Clip commands and holes](references/clips.md) · [Example](examples/windows.json)
- **Animate**: `animations:[{property:'rotate',origin:[x,y],duration:2000,iterations:'infinite',easing:'linear',keyframes:[{at:0,value:0},{at:1,value:360}]}]`. Clockwise degrees. Share a duration in ms; repeat values to hold still. Static rotation uses `transforms:[{kind:'rotate',degrees:30,pivot:[x,y]}]`. SVG can animate; PNG is static. [Preset tracks](references/animation.md)

For JavaScript hosts only: [register definitions and custom ribbons](references/host.md).

## Generate and verify

Use a short generator, one definition per repeated unit. Derive labels and checks from the same data. Give the subject space; keep text out of paths and motion envelopes. Run generation, CLI render (includes validation) and checks together. Inspect the actual export for geometry, legibility and seams. Report only discrepancies rather than printing XML; fix defects in the generator.

Batch only missing fields by [catalog name](manifest.json), e.g. `retikz schema extension star-shape ticks-mark`. Use `retikz schema core path --path "arrow,marks"` for shared fields. If a provider is missing, check `retikz doctor --json`.
