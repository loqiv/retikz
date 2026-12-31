---
name: retikz-core
description: Draw diagrams and illustrations as Retikz Core JSON IR and export SVG or Canvas PNG. Use for geometry, layered paint, annotations and connections.
---

Use these recipes directly; skip setup probes and help. Preserve scale and legibility. Put shared fonts, strokes, and repeated roles in root `theme.defaults` / `theme.classes`; add semantic `$color.*` tokens and `theme.dark` only when light/dark or theme switching is requested. Derive measured points and labels from the same data; let Core place anchors and path labels. Keep the full text box clear of lines and arrowheads, not just its anchor.

## Theme, tokens, defaults and classes

Configure styling once on `scene.theme` (`mode?`, `name?`, `tokens?`, `dark?`, `defaults?`, `classes?`):

- **On-demand Light / Dark split (choose by prompt intent):**
  - **Single static theme (default, when no theme switching is requested):** style freely with direct CSS colors or simple tokens; hoist shared baselines to `theme.defaults` and genuinely repeated multi-property roles to `theme.classes`—omit `theme.dark` and unnecessary token layers.
  - **Theme / Light+Dark switching (only when requested):** use built-in `$color.foreground.*`, `$color.background.*` (use `$color.background.base` / `$color.background.surface` for canvas/panel fills—never hardcoded `#fff`), `$color.emphasis.*`, and `$color.status.*` directly. **Never override built-in `foreground` or `background` in `theme.tokens` with light-only hex without pairing `theme.dark`**, because `theme.tokens` overrides built-in dark tokens. Put custom brand/category colors in `theme.tokens.color.custom.*` or `theme.tokens.palette.*` and **pair every one with high-contrast dark values in `theme.dark`**; keep `children` free of hardcoded light/dark `#hex` fills, strokes, or text colors. Export both variants from the same IR via `--theme light` and `--theme dark`.
- **`theme.tokens` sibling keys** (`color?`, `palette?`, `font?`, `spacing?`, `radius?`, `stroke?`, `shadow?` — note `palette` is a **sibling** of `color`, never inside `color`):
  - Built-in `$color.*`: `$color.foreground.{primary,secondary,muted,subtle}`, `$color.background.{base,surface,subtle}`, `$color.emphasis.{primary,secondary,accent}`, `$color.status.{success,warning,error}`.
  - Custom & palettes: `theme.tokens.color.custom.{k}` → `$color.custom.<k>`; `theme.tokens.palette.{categorical,sequential,diverging,<name>}` (static CSS color arrays, no `$`) → `$palette.<name>.<index>` (0-based).
  - Scales & fonts: `$spacing.{xs,sm,md,lg,xl}` (seed `spacing`, default `4`), `$radius.{none,sm,md,lg,full}` (seed `radius`, default `6`), `$stroke.{thin,normal,thick}` (seed `stroke`, default `1`), `$font.{sans,serif,mono}` (under `theme.tokens.font`), `$shadow.{sm,md,lg,xl,2xl}`.
- **Light / Dark mechanics:** `theme.mode:'light'|'dark'` (default `'light'`); `theme.dark` layers dark overrides onto `theme.tokens`; CLI `--theme light|dark` overrides `theme.mode`. Built-in `theme.defaults` adapts node (`fill`/`stroke`/`textColor` set) and path (`stroke` omitted, so `path.style.color` supplies fallback colors and numeric tints for unset stroke, arrows, marks, and label `textColor`; explicit `stroke`/`textColor` still take precedence) to Light/Dark.
- **Size `theme` to the diagram:**
  - Put scene-wide font, stroke, `lineCap`/`lineJoin`, padding, or arrow/label baselines in `theme.defaults` (`style`, `position`, `node`, `path`, plus opt-in `namespace:type` composite channels; no `reset`). Inside `defaults.path` and `classes.<name>.path`, decoration keys are **singular** (`label`, `arrow`, `mark` — never `marks`) and set default style/placement for existing decorations without creating missing ones.
  - Add `theme.classes` only when a multi-property role (e.g., `plain`, `dot`, repeated nodes, shared `radialGradient` fills) actually repeats enough to beat inline styling—small or mostly unique diagrams can omit `theme.classes` and rely on `theme.defaults` + inline styles/tokens. Class entries take `{style?,position?,node?,path?}` (plus opt-in `namespace:type`), applied via `class:'role'` or `class:['base','accent']` (last wins, then inline); keep unique one-offs inline rather than inventing single-use classes or tokens.
  - Use `scope.defaults` for subtree overrides (`reset:true` or `reset:['node'|'path'|'position'|'namespace:type']` falls back to `theme.defaults`). See [scopes and class order](references/scopes.md).

## Drawing recipes

- **Light and texture.** `style.fill`/`stroke` accept CSS colors, `$color.*`/`$palette.*`, or paints: `{kind:'linearGradient',angle:90,stops}`, `{kind:'radialGradient',center:[0.35,0.3],radius:0.75,stops}` (box fractions; stops accept `$color.*`/`$palette.*`), `{kind:'pattern',shape:'lines'|'dots'|'grid',size:8,rotation:45,color:'$color.foreground.muted'}`, `conicGradient`, `image`. Put repeated gradients once in `theme.classes`.
- **Layers.** Default `zIndex` is `0`; higher integer `zIndex` paints above siblings (prefer natural child order without `zIndex`, or ensure foreground text has higher `zIndex` than any background panel). Supports `style.shadow` (`'$shadow.sm'`–`'$shadow.2xl'`, `'none'`, or `{offsetX,offsetY,blur?,color?,opacity?}`), `blendMode`, `opacity` (0–1 or overall/fill/stroke), `fillRule:'evenodd'`, and local `scope.clip:{kind:'rect',params:{x,y,width,height}}`.
- **Contours.** ≥2 steps per path (or one self-contained `rectangle` step): start with `move`, then `line` (`to:[x,y]`, `{id,anchor,offset}`, `{relative:[dx,dy]}`, `{relativeAccumulate:[dx,dy]}`), `curve` (`control`), `cubic` (`control1`,`control2`), `smooth` (`points:[...targets]`, optional `tension`), or `bend` (`to`, `bendAngle`, `bendDirection:'left'|'right'`, or `outAngle`/`inAngle` with `looseness`). **Use `smooth` (~16–28 knots; closed loop: `move` to `p[0]` → `smooth` through `[...p.slice(1),p[0]]` → `cycle`, noting repeating `p[0]` can leave a slight seam corner—use `cubic` for exact smooth seams) or `cubic` for curves/contours instead of dense `line` polylines.** Put measured extrema at endpoints; close fills with `cycle`. For `circlePath`/`ellipsePath`, move to center first (`closed:'open'|'chord'|'sector'`; omit angles/closed for full circle; ellipse `radius:{x,y}`). `arc` defaults center to cursor; `rectangle` takes `from`/`to`; `axis-line` and `fold` (2-leg `via:'-|'|'|-'`, or 3-leg `'-|-'|'|-|'` with optional `fraction`); `path.cornerRadius` rounds line-to-line joints.
- **Annotations.** Node `label:{text:'A',position:'top',distance:'$spacing.lg',pin:true}` (`placement:'inside'|'outside'`, `align`, `rotate`; `pin` outside only). Path `marks:[{position:0.5,shape:'stealth'}]` (`normal`, `open`, `stealth`, `openStealth`, `circle`, `openCircle`, `times`, `plus`, `check`, `star`; `length`/`width` scale with `strokeWidth`×`scale`); `arrow.start`/`arrow.end` for endpoints. Path/step `label`: `position` (0–1 or named like `'midway'`), `side` (`top`/`right`/`bottom`/`left`/`center`), `distance` (number or `$spacing.*`), optional `sloped:true`, `interrupt:true,gap:'$spacing.sm'` (unfilled built-in `stroke` path only), `positionMode:'step'|'length'`.
- **Shapes and placement.** Shapes: `rectangle`, `circle`, `ellipse`, `diamond`, `{type:'polygon',params:{sides:6}}` (`shape.params.cornerRadius` accepts number or `$radius.*` on `rectangle`/`diamond`/`polygon` only—not `circle`/`ellipse`). Positions: `[x,y]`, polar `{origin,angle,radius}`, relative `{of,direction,distance}` or `{of,offset:[dx,dy]}`, midpoint `{between:[{id:'a'},{id:'b'}],fraction:0.5}`. Anchors: directions, degrees, or `{side,fraction}`. Layout: `width`, `minimumSize:{width,height}` (no `layout.height`), `padding`/`margin` (number, `$spacing.*`, or `{default,x,y,top,right,bottom,left}`), `maxTextWidth`, `textWrap:'wrap'|'nowrap'`, `textAlign:'start'|'middle'|'end'`, `lineHeight` (all under `layout`, never `style`). Right/down positive; angles clockwise in degrees.

## Generate one scene

Write a tight, direct UTF-8 ESM script (`.mjs`, `import` only) focused strictly on requested elements—skip unrequested sidebars, Q&A boxes, or redundant bottom summary strips.

- Hoist scene-wide baselines to `theme.defaults` and genuinely repeated roles to `theme.classes` (skip `classes` when reuse is minimal); only add semantic `$color.*` tokens and `theme.dark` when theme switching is requested.
- Round computed coordinates to 1 decimal (`const r = n => Math.round(n * 10) / 10`) and use `smooth` (~16–28 knots) for curves.
- Merge disjoint same-style strokes (gridlines, ticks, guides, repeated tails/hatches) into one `path` via repeated `move`+`line`/`cubic` pairs.

```js
import { writeFileSync } from 'node:fs';

const scene = {
  type: 'scene',
  version: 1,
  viewBox: { x: 0, y: 0, width: 360, height: 100 },
  theme: {
    tokens: {
      font: { sans: '"Microsoft YaHei", "PingFang SC", system-ui, sans-serif' },
      color: { custom: { surface: '#e5f2f1', accentBorder: '#2f8a7d' } },
      radius: 8,
      stroke: 2,
    },
    // Include `dark` only when light/dark switching is requested:
    dark: { color: { custom: { surface: '#163533', accentBorder: '#5eead4' } } },
    defaults: {
      node: {
        shape: { type: 'rectangle', params: { cornerRadius: '$radius.md' } },
        layout: { minimumSize: { width: 96, height: 40 } },
        style: {
          fill: '$color.background.surface',
          stroke: '$color.foreground.primary',
          strokeWidth: '$stroke.normal',
          textColor: '$color.foreground.primary',
          font: { family: '$font.sans', size: 16, weight: 'bold' },
        },
      },
      path: {
        style: {
          stroke: '$color.foreground.primary',
          strokeWidth: '$stroke.normal',
          lineCap: 'round',
          lineJoin: 'round',
        },
        label: {
          position: 0.5,
          side: 'top',
          distance: '$spacing.md',
          font: { family: '$font.sans', size: 14 },
          textColor: '$color.foreground.primary',
        },
      },
    },
    classes: {
      accent: {
        node: { style: { fill: '$color.custom.surface', stroke: '$color.custom.accentBorder' } },
      },
    },
  },
  children: [
    { type: 'node', id: 'a', position: [70, 50], text: 'A' },
    { type: 'node', id: 'b', class: 'accent', position: { of: 'a', offset: [220, 0] }, text: 'B' },
    {
      type: 'path',
      style: { dashPattern: [6, 4] },
      arrow: { end: { shape: 'stealth' } },
      label: { text: 'Go' },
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

- Put `dot` (`shape:'circle', layout:{padding:0,minimumSize:8}`) and `plain` (`layout:{padding:0}, style:{fill:'none',stroke:'none'}`) in `theme.classes` when reused. Set both paints on shapes inside a plain-text scope.
- Rotate a node about its center with `rotate:-90`; for a group or custom pivot use `scope.transforms:[{kind:'rotate',degrees:-90,pivot:[x,y]}]`.
- `font.weight`: `'normal'`, `'bold'`, or a finite number (typically `100`–`900`; never numeric strings like `'600'`); `font.style`: `'normal'`, `'italic'`, `'oblique'`. Styled lines: `text:[{text:'Title',font:{weight:'bold'}},{text:'Sub',fill:'$color.foreground.secondary'}]`; inline spans need the line wrapper: `text:[{segments:[{text:'ΔH = '},{text:'−30',fill:'$color.emphasis.primary'}]}]`.
- For flush text, place `{type:'coordinate',id:'c',position:[x,y]}` then `position:{kind:'anchor',target:{id:'c'},selfAnchor:'left'}` (`right`/`top-left`) with `layout:{padding:0}` (e.g. `class:'plain'`) so default node padding does not inset the text.
- Keep overlaps, arrows, marks, and named targets in separate paths. Start with default arrow sizes. Inline path label: `label:{text:'Flow',position:0.5,interrupt:true,gap:'$spacing.sm',sloped:true}` on an unfilled built-in `stroke` path.

## When a detail is missing

Write and run `render` directly—do **not** query `retikz schema` or open extra files for fields shown above. Only on `render` error or a missing field:

- **Narrow schema query:** `retikz schema core path --path "children.kind,marks" --json` or `retikz schema core scene --path "theme.tokens,theme.classes" --json`.
- **Single topic ref:** [paint](references/paint.md), [nodes](references/nodes.md), [paths](references/paths.md), [scopes](references/scopes.md), [host](references/host.md).
- **Examples:** [paint-and-clip](examples/paint-and-clip.json), [path-steps](examples/path-steps.json), [labels-and-marks](examples/labels-and-marks.json), [showcase](examples/showcase.json), [generate-scene](scripts/generate-scene.js).
