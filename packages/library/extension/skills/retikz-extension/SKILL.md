---
name: retikz-extension
description: Draw specialized Retikz nodes, connection ports, arrows, path marks, clipped patterns and variable-width ribbons. Translate animation presets into JSON tracks. Use with Retikz Core scenes. 扩展形状、连接面、箭头、路径标记、裁剪、填充图案、流带与动画。
---

# Draw with Extension

The CLI registers Extension on Core elements. Start from a centered box or an open path; add just the relevant fields. Use the inline recipes first. Follow a link only for missing details.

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
- **Path ends**: set both tips on one path, e.g. `arrow:{start:{shape:'bar'},end:{shape:'crowFoot'}}` for one-to-many. Use the requested endpoints unchanged. The engine trims the shaft, so its SVG path stops short of the tip. Do not compensate with overlap or shorter coordinates. Keep tip defaults unless dimensions are specified; use `scale` for proportional resizing. For filled tips use `diamond`, `kite`, `square`; outlines: `openDiamond`, `openKite`, `openSquare`. [Example](examples/connections.json)
- **Along a path**: `marks:[{shape:'chevrons',position:0.25},{shape:'ticks',position:0.5,params:{count:2}}]`. Both counts range from 1 to 3. Position is a fraction of total arc length; orientation follows the tangent. Use `rotate:0` for page-upright glyphs (e.g. oplus); keep auto rotation for directional symbols. For bullseye, fill paints the center dot, so contrast it with the ground. For oplus, `params:{filled:true}` uses fill for the backing disk; stroke draws the plus. [All tips and marks](references/arrows-marks.md)
- **Sizing**: tip and mark `length,width` multiply the **path stroke width**. For grouped marks on a 2-unit stroke try `length:10,width:10,strokeWidth:1` (20 × 20 nominal box). Mark stroke and spacing scale locally.
- **Bands**: path with `style.fill`, open steps (cubic: `control1,control2,to`), `kind:'ribbon'` and `kindOptions:{mode:'centerline',width:{kind:'fixed',value:12}}`. For varying widths use `width:{kind:'stops',stops:[{offset:0,value:4},{offset:1,value:22}]}`. Offsets are arc-length fractions. Defaults: linear interpolation, flat ends. Check widths at the stops in the input and inspect the rendered silhouette and caps. Measure across the normal, not between the nearest outline vertices. Also taper, profile and two authored boundaries. [Widths, edges, caps and labels](references/ribbons.md) · [Examples](examples/ribbons.json)

## Surfaces and motion

- **Repeat a texture**: `style:{fill:{kind:'pattern',shape:'waves',size:24,stroke:'#123',strokeWidth:2,lineCap:'square',background:'#fff'}}`. Also bricks, honeycomb, triangles, chevron and crosses. Square caps extend strokes across tile seams. For checkerboard, staggeredDots and stars use fill instead of stroke. Scale size, radius and strokeWidth in proportion. For edge-to-edge panels set `stroke:'none'` on the node style, not on the pattern. A pattern fills the contour without an extra clip. [Motif sizing and paint](references/patterns.md)
- **Crop a group**: use a scope with `position:[x,y],clip:{kind:'circle',params:{cx:40,cy:40,r:32}}` in local coordinates. For a hole use `clip:{kind:'compound',params:{fillRule:'evenodd',children:[outer,inner]}}` with complete clip objects (ellipse uses `cx,cy,rx,ry`). Use `box` with `style:{fill,stroke:'none'}` for solid panels under the clip. Also polygon and path. For translucent strokes use `style.opacity` with `{stroke:0.4}`. [Clip commands and holes](references/clips.md) · [Example](examples/windows.json)
- **Animate**: `animations:[{property:'rotate',origin:[x,y],duration:2000,iterations:'infinite',easing:'linear',keyframes:[{at:0,value:0},{at:1,value:360}]}]`. Clockwise degrees. Share a duration in ms; repeat values to hold still. Static rotation uses `transforms:[{kind:'rotate',degrees:30,pivot:[x,y]}]`. SVG can animate; PNG is static. [Preset tracks](references/animation.md)

For JavaScript hosts only: [register definitions and custom ribbons](references/host.md).

## Generate and verify

Define each repeated unit once. Derive labels and checks from the same data. Keep text clear of paths and motion envelopes. Inspect the actual export for geometry, legibility and seams.

Batch only missing fields by [catalog name](manifest.json), e.g. `retikz schema extension star-shape ticks-mark`. Use `retikz schema core path --path "arrow,marks"` for shared fields. If a provider is missing, check `retikz doctor --json`.
