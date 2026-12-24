---
name: retikz-core
description: Draw diagrams and illustrations as Retikz Core JSON IR and export SVG or Canvas PNG. Use for geometry, layered paint, annotations and connections.
---

Use these recipes directly; skip setup probes and help. Preserve scale and legibility. For measured geometry, derive repeated points and labels from the same data. For connections, let Core place endpoints and labels. Keep the full text box clear of lines and arrowheads, not just its anchor.

## Drawing recipes

- **Light and texture.** Node and path `style.fill` and `style.stroke` accept CSS colors or paints. For directional shading use `{kind:'linearGradient',angle:90,stops}`; for volume use `{kind:'radialGradient',center:[0.35,0.3],radius:0.75,stops}` (box fractions). For both define `const stops = [{offset:0,color:'#def'},{offset:1,color:'#48a'}]`. For hatching or texture use `{kind:'pattern',shape:'lines',size:8,rotation:45,color:ink}` (also dots/grid) instead of hand-clipping repeated hatch segments. Other paints: conicGradient, image.
- **Layers.** Higher integer `zIndex` paints above siblings, ties keep order. Use `style.shadow` ('sm' to '2xl', 'none', or `{offsetX,offsetY,blur,color,opacity}`), blendMode, opacity (0–1 or overall/fill/stroke), fillRule:'evenodd' for holes. Clip a scope with `clip:{kind:'rect',params:{x,y,width,height}}` in local coordinates.
- **Contours.** Use at least two steps per path. Start with move, then line (both use `to:[x,y]`), curve with control, cubic with control1 and control2, smooth through points, or bend with to and bendAngle. Put measured extrema at endpoints. Close fills with cycle. For circlePath or ellipsePath, move to the center first, then use `{type:'step',kind:'circlePath',radius:r,startAngle:0,endAngle:180,closed:'open'}`. For a partial arc specify open to avoid the default chord. Omit angles and closed for a full circle; ellipse radius is `{x,y}`. arc uses the cursor as default center. rectangle takes from/to. Route with axis-line or fold (via:'-|' or '|-'); path.cornerRadius rounds line joints.
- **Annotations.** Add `label:{text:'A',position:'top',distance:16,pin:true}` to a node (pin only outside). On paths use `marks:[{position:0.5,shape:'stealth'}]` for tangent arrows; set arrow.start/end separately for endpoints. Defaults don't create arrows.
- **Shapes and placement.** Node shapes: rectangle, circle, ellipse, diamond, `{type:'polygon',params:{sides:6}}`. Node/coordinate position: fixed [x,y], polar `{origin,angle,radius}`, relative `{of,direction,distance}` or `{of,offset:[dx,dy]}`, midpoint `{between:[{id:'a'},{id:'b'}],fraction:0.5}`. Right and down are positive; angles clockwise in degrees.
- **Reuse.** Use scope.defaults (`defaults.node`, `defaults.path.style`, shared style, reset), not scene defaults. Isolate child IDs with localNamespace; apply transforms in reverse order. Scene and scope select theme.

## Generate one scene

UTF-8 ESM generator. Keep scripts concise and focused on requested content—delegate anchors (`{id,anchor}`), `path.label`, `pattern` fills, `scope.defaults` (for shared font/stroke/fill) and `scope` `rotate` transforms to Core instead of repeating styles, hand-computing coordinates or adding unrequested decorative panels. Nodes center on position. Omit viewBox for automatic bounds. Define IDs first; reference anchors instead of computing box edges. Put `label` on the path or on a single line step, not a hand-positioned midpoint. Use `side` top/right/bottom/left.

```js
import { writeFileSync } from 'node:fs';

const ink = '#183b39';
const box = (id, position, text) => ({
  type: 'node',
  id,
  position,
  text,
  cornerRadius: 8,
  layout: { minimumSize: { width: 96, height: 40 } },
  style: { stroke: ink, fill: '#e5f2f1', textColor: ink, font: { family: 'sans-serif', size: 16, weight: 'bold' } },
});
const scene = {
  type: 'scene',
  version: 1,
  viewBox: { x: 0, y: 0, width: 360, height: 100 },
  children: [
    box('a', [70, 50], 'A'),
    box('b', { of: 'a', offset: [220, 0] }, 'B'),
    {
      type: 'path',
      style: { stroke: ink, strokeWidth: 2, dashPattern: [6, 4], lineCap: 'round', lineJoin: 'round' },
      arrow: { end: { shape: 'stealth' } },
      label: { text: 'Go', position: 0.5, side: 'top', distance: 8, font: { size: 14 }, textColor: ink },
      children: [
        { type: 'step', kind: 'move', to: { id: 'a', anchor: 'right' } },
        { type: 'step', kind: 'line', to: { id: 'b', anchor: 'left' } },
      ],
    },
  ],
};
writeFileSync('scene.json', JSON.stringify(scene), 'utf8');
```

## Adapt the scene

- For a dot use `shape:'circle', layout:{padding:0,minimumSize:8}`. For plain text use `style:{fill:'#00000000',stroke:'#00000000',textColor:ink}`. Set both paints on shapes inside a text scope.
- Rotate a single text or shape node about its center with `rotate:-90` on the node. For a group or custom pivot use scope `transforms:[{kind:'rotate',degrees:-90,pivot:[x,y]}]`.
- Use CSS font families, `weight` (`'normal'`, `'bold'` or numeric `100`–`900`, not numeric strings) and `style` (`'normal'`, `'italic'` or `'oblique'`). Prefer vector shapes to rare glyphs that may be missing. Styled lines: `text:[{text:'Title',font:{weight:'bold'}},{text:'Subtitle',fill:'#64748b'}]`; inline styled spans on one baseline require the line array wrapper: `text:[{segments:[{text:'ΔH = '},{text:'−30',fill:'#2563eb'}]}]`.
- `layout.textAlign` (start/middle/end) aligns lines, not the centered block. For flush text, place `{type:'coordinate',id:'c',position:[x,y]}` then use `position:{kind:'anchor',target:{id:'c'},selfAnchor:'left'}` (or right, top-left).
- For compact SVG, collect disjoint, same-style ticks or hatch lines in one path: repeat `move`, `line` pairs. Keep overlaps, arrows, marks and named targets separate. Start with default arrow sizes; explicit length and width scale with stroke width. For inline text use `label:{text:'Flow',position:0.5,interrupt:true,gap:6,sloped:true}` on an unfilled path.

## When a detail is missing

Choose the narrowest source, not a reading list:

- **One uncertain field or related keys:** batch within one component, e.g. `retikz schema core path --path "children.kind,marks" --json` or `retikz schema core node --path "label,layout" --json`. You can repeat `--path`. Compare [components](manifest.json) with `retikz schema core node path --depth 1 --json` (no --path). Resolve `$ref` within `data.schema` or each `data.paths` / `data.schemas` entry.
- **Need a complete composition:** pick one of [layered paint and clip](examples/paint-and-clip.json), [curves](examples/path-steps.json), [pins and marks](examples/labels-and-marks.json), [scope defaults](examples/showcase.json) or [computed routes](scripts/generate-scene.js).
- **Missing a constraint?** Choose the matching topic: [paint and stroke](references/paint.md), [shapes, anchors and text](references/nodes.md), [routing, arrows and marks](references/paths.md), [scopes, identity and motion](references/scopes.md) or [JS host registration](references/host.md).
