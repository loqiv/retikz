---
name: retikz-core
description: Create Retikz Core diagrams as compact JSON IR and export SVG or Canvas PNG. Includes a working scene, styles, paths and CLI commands.
---

Start with the scene below. For diagrams made of labels, shapes and paths, adapt it directly; you don't need a schema lookup or setup probe. Keep the drawing to scale where specified. Make labels legible without obscuring the geometry.

## Generate one scene

Save as a UTF-8 JavaScript module (e.g. `draw.js` in an ESM project). Coordinates increase right and down. Nodes and text are centered on `position`; allow room for half the label width on each side.

```js
import { writeFileSync } from 'node:fs';

const ink = '#183b39';
const clear = '#00000000';
const scene = {
  type: 'scene',
  version: 1,
  viewBox: { x: 0, y: 0, width: 360, height: 120 },
  children: [],
};
const box = (id, x, text) => ({
  type: 'node',
  id,
  position: [x, 70],
  text,
  cornerRadius: 8,
  layout: { minimumSize: { width: 96, height: 40 } },
  style: { stroke: ink, fill: '#e5f2f1' },
});
scene.children.push(box('a', 70, 'A'), box('b', 290, 'B'), {
  type: 'path',
  style: { stroke: ink, strokeWidth: 2, dashPattern: [6, 4], lineCap: 'round', lineJoin: 'round' },
  arrow: { end: { shape: 'stealth' } },
  children: [
    { type: 'step', kind: 'move', to: { id: 'a', anchor: 'right' } },
    { type: 'step', kind: 'line', to: { id: 'b', anchor: 'left' } },
  ],
});

const labels = {
  type: 'scope',
  defaults: {
    node: {
      layout: { padding: 0 },
      style: {
        stroke: clear,
        fill: clear,
        textColor: ink,
        font: { family: 'sans-serif', size: 16, weight: 'bold', style: 'normal' },
      },
    },
  },
  children: [],
};
scene.children.push(labels);
for (const [x, text] of [
  [70, 'Start'],
  [290, 'End'],
]) {
  labels.children.push({ type: 'node', position: [x, 24], text });
}
writeFileSync('scene.json', JSON.stringify(scene), 'utf8');
```

## Adapt the scene

- Use a CSS font family or fallback list. In `style.font`, use `weight` (`normal`, `bold` or a number) and `style` (`normal`, `italic` or `oblique`). Set label color with `style.textColor`. Avoid rare Unicode glyphs (such as `↺`) that can render as missing-glyph boxes on system fonts like `Microsoft YaHei`; prefer vector primitives or common symbols.
- For multi-line rich text in one node, pass a `text` array of styled lines: `text: [{ text: 'Title', font: { size: 13, weight: 'bold' }, fill: '#0f172a' }, { text: 'Subtitle', font: { size: 11 }, fill: '#64748b' }]`.
- `layout.textAlign` (`'start' | 'middle' | 'end'`) aligns lines within the text block, while the block itself stays centered inside a fixed-width `node`. To pin a heading or body flush left/right against an edge, place a `coordinate` (`{ type: 'coordinate', id: 'c1', position: [x, y] }`) and anchor the text node with `position: { kind: 'anchor', target: { id: 'c1' }, selfAnchor: 'left' }` (or `'right'`, `'top-left'`).
- Path `style` accepts `stroke`, `strokeWidth`, `fill`, `opacity` (0–1), `lineCap` (butt, round, square) and `lineJoin` (miter, round, bevel). Omit `dashPattern` for solid lines.
- Connect nodes by ID and anchor (`left`, `right`, `top`, `bottom`). Core trims and orients the arrow. Set `arrow` on each directed path; defaults style arrows but don't create them. Start with the built-in arrow size; explicit length and width scale with stroke width. For inline path labels that break the stroke or follow its angle, add `label: { text: 'Flow', position: 0.5, interrupt: true, gap: 6, sloped: true }` on the `path`.
- For free paths use `to: [x, y]`. Start with a move, then a line or curve. Quadratic: `{type:'step', kind:'curve', control:[cx,cy], to:[x,y]}`. Cubic: `kind:'cubic'` with `control1`, `control2`, `to`. Put measured points and extrema at endpoints, not controls. Close fills with `{type:'step', kind:'cycle'}`.
- Use textless nodes for boxes and dots. A dot of diameter 8 uses `shape:'circle', layout:{padding:0,minimumSize:{width:8,height:8}}`. Set stroke and fill explicitly inside a text scope.
- Put shared `defaults.node` or `defaults.path.style` on a scope, not the scene; emit only overrides. Keep paint order. Group independent ticks or grid lines as move/line pairs in one path per style. Separate overlapping strokes, arrows and targets.

## Export and inspect

Use one small generator for the requested diagram. Generate repeated geometry from the same coordinates as its labels. Serialize the scene once without indentation. In one shell, generate, render and check the result. `render` validates; fix any reported errors before reading the export. PowerShell (UTF-8):

```powershell
node draw.js
if ($LASTEXITCODE) { exit $LASTEXITCODE }
$cli = '.\node_modules\.bin\retikz.cmd'
& $cli render scene.json -o result.svg --json
if ($LASTEXITCODE) { exit $LASTEXITCODE }
[xml]$doc = Get-Content result.svg -Raw -Encoding UTF8
$doc.svg.viewBox
$doc.GetElementsByTagName('text') | ForEach-Object { $_.InnerText }
```

For Canvas, render to `result.png` instead and omit XML checks. Inspect the actual export for layout, connections and legibility. If your viewer is bitmap-only, don't send it SVG or write a renderer. For an SVG deliverable with a visual layout check, pass both outputs in one `render` call to compile once: `& $cli render scene.json -o result.svg -o preview.png --bg white --json`. View that temporary PNG, then remove it if only SVG was requested. This checks Canvas, not SVG pixels: also check the relevant geometry and text in the exported SVG itself, and distinguish the two checks when reporting. Deliver only requested formats. Fix defects in the generator, not the export.

## Only if needed

See the [manifest](manifest.json) for unknown components. If specific fields are still unclear, batch-fetch them in one call at the default depth: `retikz schema core <component> --path <field1> --path <field2> --json` (or quoted `--path "<field1>,<field2>"`), or fetch multiple components at once with `retikz schema core node path --json`. Use `node --path animations` for node tracks, `path --path children.kind` for steps or `scope --path children.type` for child types. Avoid `children.children`: it mixes steps and nested elements. Resolve `$ref` within `data.schema` (or each entry under `data.paths` / `data.schemas`).

For missing patterns: [curves and fills](examples/path-steps.json), [shared styles and waypoints](examples/showcase.json), [computed routes](scripts/generate-scene.js).
