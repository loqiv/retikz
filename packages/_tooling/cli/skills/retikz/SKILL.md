---
name: retikz
description: Draw with Retikz, discover providers and schemas, validate or render JSON scenes, and diagnose CLI errors. Start with this guide directly, without listing project files or searching dependencies.
---

## Choose one guide

For a new drawing, open `node_modules/@retikz/<pkg>/skills/retikz-<pkg>/SKILL.md` directly. Choose by the calculation to delegate, even for exact dimensions:

- `extension`: connectable node shapes (contour, cross, sector, star, trapezoid, parallelogram, hexagon, cylinder, elliptic capsule), even without edges; ports, arrowheads, path marks, clips, repeating fills, ribbons and animation presets.
- `standard`: standalone outlines (circle, ellipse, rectangle, regular polygon, star, arc, sector), grid lines, axes, legends, trees, arrays, maps, matrices, queues, stacks, branching chains, cards, fields, code entities and framed surfaces.
- `layout`: arrange children by wrapping, grid cells, overlays or shared columns.
- `tex`: formulas (公式 / LaTeX); add `--tex`.
- `core`: freeform paths, nodes, text and connections not covered above.

Use the component instead of hand-computing its geometry. When the recipe suffices, render first. Use other installed guides and schemas only for gaps, never package scans, source, builds or declarations. Skip drawing guides for existing scenes.

## Render and check

Generate compact UTF-8 JSON, e.g. in JS `JSON.stringify({type:'scene',version:1,viewBox:{x:0,y:0,width,height},children})`. In Windows PowerShell set `$OutputEncoding = [Text.UTF8Encoding]::new($false)` before piping text.

Use a short generator for repeated elements. Run generation, render and a focused check together. Render validates. Use `-` instead of a file for stdin.

```sh
./node_modules/.bin/retikz render scene.json -o figure.svg --json
```

PowerShell: `.\node_modules\.bin\retikz.cmd`. Repeat `-o` for multiple targets; for a temporary Canvas preview add `-o preview.png` in the same pass and remove it afterwards. On success check `artifacts` and inspect the drawing. For SVG check frame, labels and key geometry, accounting for nested transforms and rounding. Return concise measurements or discrepancies, not XML. Fix the input, never patch the export.

On failure read `errors`, correct and retry; stale files may remain. Query missing fields on their owner, e.g. `retikz schema core node --path "layout,style.font" --json`. [Command reference](references/packages.md): advanced queries, validation without export, themes, PNG and troubleshooting.
