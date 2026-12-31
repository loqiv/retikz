---
name: retikz
description: Draw with Retikz, discover providers and schemas, validate or render JSON scenes, and diagnose CLI errors. Start here directly—skip repo scans, directory listings, git status, or reading package.json.
---

## Choose one guide

Local CLI: `./node_modules/.bin/retikz` (PowerShell: `.\node_modules\.bin\retikz.cmd`). Skip `ls`, `rg`, `git status`, `package.json` and `Get-Command`. Open **only** the single best-matching `node_modules/@retikz/<pkg>/skills/retikz-<pkg>/SKILL.md`—and if a topic reference below matches, open that **one** `references/<topic>.md` (plus any user input file) **in the same turn** so guides are read in one round. Never pre-read multiple package guides or `manifest.json`. Choose by the calculation to delegate:

- `extension`: connectable node shapes (contour, cross, sector, star, trapezoid, parallelogram, hexagon, cylinder, elliptic capsule), even without edges; ports, arrowheads, path marks, clips, repeating fills, ribbons and animation presets. Refs under `references/`: `shapes.md`, `boundaries.md`, `arrows-marks.md`, `ribbons.md`, `patterns.md`, `clips.md`, `animation.md`.
- `standard`: standalone outlines (circle, ellipse, rectangle, regular polygon, star, arc, sector), grid lines, axes, legends, trees, arrays, maps, matrices, queues, stacks, branching chains, cards, fields, code entities and framed surfaces. Refs under `references/`: `shapes.md`, `presentation.md` (grid/axes/legend/surface), `collections.md` (array/map/matrix/queue/stack/tree/chain), `cards.md`, `entities.md`.
- `layout`: arrange children by wrapping, grid cells, overlays or shared columns (`SKILL.md` is self-contained for standard layouts).
- `tex`: formulas (公式 / LaTeX); add `--tex` only after `doctor --json` reports `data.tex: true`.
- `core`: freeform paths, nodes, text and connections not covered above (`SKILL.md` is self-contained for most diagrams). If no formula route is listed here, use Unicode text and paths for math, not `$...$` or math segments.

Delegate geometry to components. **Render first from the recipe**: do not run `retikz schema` or read `examples/*.json`/`manifest.json` to verify documented fields. Only on `render` failure or a genuinely absent field, batch narrow schema queries (`--path`, `--depth 2`) in one shell call—avoid wide subtrees (`children`, `style.fill`, `arrow`) that exceed output limits. Use other installed guides and schemas only for gaps, never package scans, source, builds or declarations. Skip drawing guides for existing scenes.

## Render and deliver

Emit compact UTF-8 JSON `{type:'scene',version:1,viewBox:{x:0,y:0,width,height},children}`. In PowerShell set `$OutputEncoding = [Text.UTF8Encoding]::new($false)` before piping.

- **Small/medium one-offs:** pipe JSON directly to stdin (`-`) in **one** shell command (`node --input-type=module` or here-string piped into `retikz render - -o figure.svg --json`) instead of spending a separate turn writing `scene.json`.
- **Large/repetitive drawings:** write a UTF-8 **ESM** generator (`.mjs` with `import`, never `require`) that writes `scene.json`, loop over repeated elements, and run `render` directly (it includes validation):

```sh
./node_modules/.bin/retikz render scene.json -o figure.svg --json
```

Repeat `-o` only for requested targets; for light/dark variants from one IR, run `render` separately with `--theme light` and `--theme dark`. On `ok: true` with no blocking warnings, **stop immediately and deliver**: do not read/parse the exported SVG, inspect XML, generate previews, recompute geometry, or re-render. On failure read `errors`, patch IR (never patch SVG) and retry; query missing fields on their owner (`retikz schema core node --path "layout,style.font" --json`). [Command reference](references/packages.md): themes, PNG, validation without export.
