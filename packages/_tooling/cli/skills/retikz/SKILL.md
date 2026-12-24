---
name: retikz
description: Draw with Retikz, discover providers and schemas, validate or render JSON scenes, and diagnose CLI errors. Start with this guide directly, without listing project files or searching dependencies.
---

## Choose one guide

For a new drawing, open **only** the single best-matching `node_modules/@retikz/<pkg>/skills/retikz-<pkg>/SKILL.md` first—do not pre-read multiple package guides up front. Choose by the calculation to delegate, even for exact dimensions:

- `extension`: connectable node shapes (contour, cross, sector, star, trapezoid, parallelogram, hexagon, cylinder, elliptic capsule), even without edges; ports, arrowheads, path marks, clips, repeating fills, ribbons and animation presets.
- `standard`: standalone outlines (circle, ellipse, rectangle, regular polygon, star, arc, sector), grid lines, axes, legends, trees, arrays, maps, matrices, queues, stacks, branching chains, cards, fields, code entities and framed surfaces.
- `layout`: arrange children by wrapping, grid cells, overlays or shared columns.
- `tex`: formulas (公式 / LaTeX); add `--tex` only after `doctor --json` reports `data.tex: true`.
- `core`: freeform paths, nodes, text and connections not covered above. If no formula route is listed here, use Unicode text and paths for math, not `$...$` or math segments.

Use the component instead of hand-computing its geometry. When the recipe suffices, render first. Batch narrow checks or queries (e.g. `children.kind`, `--depth 2`) into one shell call, but avoid combining large subtrees (`children`, `style.fill`, `arrow`) that can exceed tool output limits. Use other installed guides and schemas only for gaps, never package scans, source, builds or declarations. Skip drawing guides for existing scenes.

## Render and deliver

Generate compact UTF-8 JSON, e.g. in JS `JSON.stringify({type:'scene',version:1,viewBox:{x:0,y:0,width,height},children})`. In Windows PowerShell set `$OutputEncoding = [Text.UTF8Encoding]::new($false)` before piping text.

Use stdin (`-`) for small one-offs. For large, repetitive or iterative drawings, save a JS generator that writes `scene.json`; loop over repeated elements. Patch only changed lines and rerun. Avoid large inline shell commands.

Run `render` directly; it includes validation.

```sh
./node_modules/.bin/retikz render scene.json -o figure.svg --json
```

PowerShell: `.\node_modules\.bin\retikz.cmd`. Repeat `-o` only for requested targets. Read the exit status, warnings and `artifacts`. On success (`ok: true`, no blocking warnings), stop and deliver the requested files—do not re-read or blindly rewrite a working generator for a second render.

Unless the user requests verification, do not generate previews, parse the exported SVG, recompute geometry or write verification scripts.

On failure read `errors`, fix the IR and retry; stale files may remain. Never patch the export. Query missing fields on their owner, e.g. `retikz schema core node --path "layout,style.font" --json`. [Command reference](references/packages.md): advanced queries, validation without export, themes, PNG and troubleshooting.
