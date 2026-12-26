---
name: retikz-extension
description: Draw specialized Retikz nodes, connection ports, arrows, path marks, clipped patterns and variable-width ribbons. Translate animation presets into JSON tracks. Use with Retikz Core scenes. 扩展形状、连接面、箭头、路径标记、裁剪、填充图案、流带与动画。
---

# Draw with Extension

The CLI registers Extension on Core elements. Start from a centered box or an open path; add just the relevant fields. Use the inline recipes first. Follow a link only for missing details.

```js
const box = (x, y, width, height, style) => ({
  type: 'node',
  position: [x, y],
  layout: { padding: 0, minimumSize: { width, height } },
  style, // Core keys: fill, stroke, strokeWidth, lineJoin, lineCap, dashPattern, opacity, font, textColor
});
const line = (...points) => ({
  type: 'path',
  children: points.map((to, i) => ({ type: 'step', kind: i ? 'line' : 'move', to })),
  style: { stroke: '#234', strokeWidth: 2 },
});
```

## Geometry

- **Nodes**: `shape:'cylinder'` (also hexagon, cross, ellipticCapsule, parallelogram, trapezoid) or `shape:{type:'star',params:{points:5,innerRadius:12,outerRadius:26}}`. Contour and sector also require params. [Shape parameters and anchors](references/shapes.md)
- **Attachment**: set `boundary:{type:'sidePorts',params:{count:2,sides:['left']}}` on the node. For a start relative to its center use `line({id,anchor:'center',offset:[dx,dy]},{id})`, not absolute sums. Keep the landing as `{id}` so the boundary chooses it. [Port and boundary options](references/boundaries.md)
- **Path ends**: `arrow:{start:{shape:'bar'},end:{shape:'crowFoot'}}` for one-to-many; omit an absent end. Open V: `straightBarb`. Filled: `diamond`, `kite`, `square`; outlines: `openDiamond`, `openKite`, `openSquare`. Keep endpoints and default tip sizes; the engine trims the shaft. Don't compensate with overlap. Use `scale` to resize. [Example](examples/connections.json)
- **Along a path**: `marks:[{shape:'chevrons',position:0.25},{shape:'ticks',position:0.5,params:{count:2}}]` (both counts 1–3). Supply fractions only, even across bends. Omit `positionMode`, `positionGeometry` and `rotate` for cumulative length and tangent alignment. [Mark shapes, paint and overrides](references/arrows-marks.md)
- **Sizing**: tip and mark `length,width` multiply the **path stroke width**. For distinct marks on a 1-unit line share `{length:20,width:20,stroke:'#234',strokeWidth:1.5}`. Add contrasting `fill` for solids and the bullseye dot. Stroke and spacing scale locally.
- **Bands**: path with `style.fill`, open steps (cubic: `control1,control2,to`), `kind:'ribbon'` and `kindOptions:{mode:'centerline',width:{kind:'fixed',value:12}}`. For varying widths use `width:{kind:'stops',stops:[{offset:0,value:4},{offset:1,value:22}]}`. Offsets are arc-length fractions. Defaults: linear interpolation, flat ends. Width is measured along the normal to the centerline by default. Also taper, profile and two authored boundaries. [Widths, edges, caps and labels](references/ribbons.md) · [Examples](examples/ribbons.json)

## Surfaces and motion

- **Repeat a texture**: `style:{fill:{kind:'pattern',shape:'waves',size:24,stroke:'#123',strokeWidth:2,lineCap:'square',background:'#fff'}}`. Also bricks, honeycomb, triangles, chevron and crosses. Square caps extend strokes across tile seams. For checkerboard, staggeredDots and stars use fill instead of stroke. Scale size, radius and strokeWidth in proportion. For edge-to-edge panels set `stroke:'none'` on the node style, not on the pattern. A pattern fills the contour without an extra clip. [Motif sizing and paint](references/patterns.md)
- **Crop a group**: use a scope with `position:[x,y],clip:{kind:'circle',params:{cx:40,cy:40,r:32}}` in local coordinates. For a hole use `clip:{kind:'compound',params:{fillRule:'evenodd',children:[outer,inner]}}` with complete clip objects (ellipse uses `cx,cy,rx,ry`). Use `box` with `style:{fill,stroke:'none'}` for solid panels under the clip. Also polygon and path. For translucent strokes use `style.opacity` with `{stroke:0.4}`. [Clip commands and holes](references/clips.md) · [Example](examples/windows.json)
- **Animate**: `animations:[{property:'rotate',origin:[x,y],duration:2000,iterations:'infinite',easing:'linear',keyframes:[{at:0,value:0},{at:1,value:360}]}]`. Clockwise degrees. Share a duration in ms; repeat values to hold still. Static rotation uses `transforms:[{kind:'rotate',degrees:30,pivot:[x,y]}]`. SVG can animate; PNG is static. [Preset tracks](references/animation.md)

For JavaScript hosts only: [register definitions and custom ribbons](references/host.md).

## Generate the scene

Define each repeated unit once and derive labels from its data. Keep text clear of paths and motion envelopes.

**Render directly once the inline recipe or the single matching reference covers the diagram**—do not read `manifest.json`, `examples/*.json`, or run `retikz schema` to confirm fields already shown. Only on validation errors or genuinely missing fields, query the specific owner (e.g. `retikz schema extension star-shape ticks-mark --json` or `retikz schema core path --path "arrow,marks" --json`). If a provider is missing, check `retikz doctor --json`.
