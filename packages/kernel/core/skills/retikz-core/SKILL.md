---
name: retikz-core
description: Draw diagrams and illustrations as Retikz Core JSON IR and export SVG or Canvas PNG. Use for geometry, layered paint, annotations and connections.
---

With the CLI installed, start from this file; skip setup probes and help. Use these recipes directly. For other capabilities or unfamiliar fields, use the lookup guide at the end. Preserve scale and legibility. Choose geometry and materials for the task; compute repeated elements and labels together.

## Drawing recipes

- **Light and texture.** Node and path `style.fill` and `style.stroke` accept CSS colors or paints. For directional shading use `{kind:'linearGradient',angle:90,stops}`; for volume use `{kind:'radialGradient',center:[0.35,0.3],radius:0.75,stops}` (box fractions). For both define `const stops = [{offset:0,color:'#def'},{offset:1,color:'#48a'}]`. For texture use `{kind:'pattern',shape:'dots',size:8,color:ink}` (also lines/grid). Other paints: conicGradient, image.
- **Layers.** Higher zIndex paints above siblings, ties keep order. Use `style.shadow` ('sm' to '2xl', 'none', or `{offsetX,offsetY,blur,color,opacity}`), blendMode, opacity (0–1 or overall/fill/stroke), fillRule:'evenodd' for holes. Clip a scope with `clip:{kind:'rect',params:{x,y,width,height}}` in local coordinates.
- **Contours.** Use at least two steps per path. Start with move, then line (both use `to:[x,y]`), curve with control, cubic with control1 and control2, smooth through points, or bend with to and bendAngle. Put measured extrema at endpoints. Close fills with cycle. For circlePath or ellipsePath, move to the center first, then use `{type:'step',kind:'circlePath',radius:r,startAngle:0,endAngle:180,closed:'chord'}`. Omit both angles and closed for a full circle; ellipse radius is `{x,y}`. arc uses the cursor as default center. rectangle takes from/to. Route with axis-line or fold (via:'-|' or '|-'); path.cornerRadius rounds line joints.
- **Annotations.** Add `label:{text:'A',position:'top',distance:16,pin:true}` to a node (pin only outside). On paths use `marks:[{position:0.5,shape:'stealth'}]` for tangent arrows; set arrow.start/end separately for endpoints. Defaults don't create arrows.
- **Shapes and placement.** Node shapes: rectangle, circle, ellipse, diamond, `{type:'polygon',params:{sides:6}}`. Node/coordinate position: [x,y], polar `{origin,angle,radius}`, relative `{of,direction,distance}`, offset `{of,offset:[dx,dy]}`, interpolate `{between:[a,b],fraction}`. Define IDs first. Right and down are positive; angles clockwise in degrees.
- **Reuse.** Use scope.defaults (`defaults.node`, `defaults.path.style`, shared style, reset), not scene defaults. Isolate child IDs with localNamespace; apply transforms in reverse order. Scene and scope select theme.

## Generate one scene

Use one UTF-8 ESM generator (`draw.js` in an ESM project). Nodes center on position. Omit viewBox for automatic bounds.

```js
import { writeFileSync } from 'node:fs';

const ink = '#183b39';
const box = (id, x, text) => ({
  type: 'node',
  id,
  position: [x, 50],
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
    box('a', 70, 'A'),
    box('b', 290, 'B'),
    {
      type: 'path',
      style: { stroke: ink, strokeWidth: 2, dashPattern: [6, 4], lineCap: 'round', lineJoin: 'round' },
      arrow: { end: { shape: 'stealth' } },
      children: [
        { type: 'step', kind: 'move', to: { id: 'a', anchor: 'right' } },
        { type: 'step', kind: 'line', to: { id: 'b', anchor: 'left' } },
      ],
    },
  ],
};
writeFileSync('scene.json', JSON.stringify(scene), 'utf8');
```

## Adapt and inspect

- For a dot use `shape:'circle', layout:{padding:0,minimumSize:8}`. For plain text use `style:{fill:'#00000000',stroke:'#00000000',textColor:ink}`. Set both paints on shapes inside a text scope.
- Use CSS font families, `weight` (normal, bold or number) and `style` (normal, italic or oblique). Prefer vector shapes to rare glyphs that may be missing. Styled lines: `text:[{text:'Title',font:{weight:'bold'}},{text:'Subtitle',fill:'#64748b'}]`.
- `layout.textAlign` (start/middle/end) aligns lines, not the centered block. For flush text, place `{type:'coordinate',id:'c',position:[x,y]}` then use `position:{kind:'anchor',target:{id:'c'},selfAnchor:'left'}` (or right, top-left).
- Group independent strokes of one style as move/line pairs; separate overlapping strokes, arrows and targets. Start with default arrow sizes; explicit length and width scale with stroke width. For inline text use `label:{text:'Flow',position:0.5,interrupt:true,gap:6,sloped:true}` on the path.

Serialize once without indentation. In one PowerShell call, run the generator, render (includes validation) and check the export. Read SVG attributes by name, **never by attribute order**. Compare values locally and print only discrepancies. Avoid regex assertions on a whole SVG: failures can echo the entire drawing. Set the expected frame to match your scene:

```powershell
node draw.js
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$cli = '.\node_modules\.bin\retikz.cmd'
& $cli render scene.json -o result.svg --json
if ($LASTEXITCODE) { exit $LASTEXITCODE }
[xml]$doc = Get-Content result.svg -Raw -Encoding UTF8
$root = $doc.DocumentElement
$expected = @{ width = '360'; height = '100'; viewBox = '0 0 360 100' }
foreach ($name in $expected.Keys) {
  $value = $root.GetAttribute($name)
  if ($value -ne $expected[$name]) { throw "Unexpected $name = $value" }
}
```

For PNG only, change the extension and omit XML checks. If the viewer only accepts bitmaps, use `-o result.svg -o preview.png --bg white` in that same render call. View the preview, not SVG bytes; don't build a renderer. Canvas checks layout, not SVG pixels. Check actual SVG geometry and text too. Fix errors, warnings, clipping, connections and legibility in the generator, not the export. Keep any preview in temporary storage, outside the deliverables. Deliver only requested formats.

## When a detail is missing

Choose the narrowest source, not a reading list:

- **One uncertain field or related keys:** batch within one component, e.g. `retikz schema core path --path "children.kind,marks" --json` or `retikz schema core node --path "label,layout" --json`. You can repeat `--path`. Compare [components](manifest.json) with `retikz schema core node path --depth 1 --json` (no --path). Resolve `$ref` within `data.schema` or each `data.paths` / `data.schemas` entry.
- **Need a complete composition:** pick one of [layered paint and clip](examples/paint-and-clip.json), [curves](examples/path-steps.json), [pins and marks](examples/labels-and-marks.json), [scope defaults](examples/showcase.json) or [computed routes](scripts/generate-scene.js).
- **Missing a constraint?** Choose the matching topic: [paint and stroke](references/paint.md), [shapes, anchors and text](references/nodes.md), [routing, arrows and marks](references/paths.md), [scopes, identity and motion](references/scopes.md) or [JS host registration](references/host.md).
