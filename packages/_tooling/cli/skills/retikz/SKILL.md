---
name: retikz
description: Start here to draw with Retikz, discover schemas and providers, validate or render JSON scenes, and diagnose CLI errors.
---

## Start with the task

This is the only default Skill. For commands on an existing scene, use the commands below without loading drawing guides.

For a new drawing, **choose by what the engine can compute before writing coordinates or reading Core**. Open the matching guide first at `node_modules/@retikz/<pkg>/skills/retikz-<pkg>/SKILL.md`. Do not scan or preload guides.

- `extension`: specialized node shapes (cylinders, capsules, trapezoids, slanted boxes, hexagons, crosses), connection ports, arrowheads, marks along paths, clips, repeating fills, ribbons and animation recipes. Start here even when exact dimensions are given.
- `standard`: measured circles, ellipses, rectangles, regular polygons, stars, arcs and sectors; grids, axes and legends; trees, arrays, queues, stacks, matrices and branching chains. Use blocks for structured cards, labelled fields and code diagrams; surfaces frame and clip artwork.
- `layout`: arrange arbitrary children by wrapping, panel grids, overlays or shared columns. For drawn grid lines use `standard`.
- `tex`: typeset formulas (公式 / LaTeX); add `--tex`.
- `core`: start here for freeform drawings, paths, text and connections when no domain guide fits. Otherwise use Core only as needed for scene structure, paint and remaining primitives.

Use the selected component for the calculation it owns. Open another guide only for a missing capability. Use installed packages' `skills/` trees and schema queries, not package READMEs, metadata, declarations, sources or builds. See the [package reference](references/packages.md) for command or package selection.

Write compact UTF-8 JSON: `{type:'scene',version:1,viewBox:{x:0,y:0,width,height},children}` in a JS generator. For an image, run local `render` directly. Fix the input and render again rather than rewriting the exported SVG. Probe the environment only on failure. Use `validate` only to check a scene without writing an image. Example (POSIX):

```sh
./node_modules/.bin/retikz render scene.json -o figure.svg --json
```

PowerShell: `.\node_modules\.bin\retikz.cmd`. Repeat `-o` to emit multiple targets (such as `-o figure.svg -o preview.png --bg white`) in a single compile pass; PNG uses Canvas with DPR 1 for frame pixels. Render only requested formats (remove temporary preview files when not requested). On failure, read `errors` from the JSON receipt, fix the cause and retry the same command. An old output may still exist. On success, use `artifacts` for paths and inspect the drawing.

## Diagnose a problem

- **Unknown field:** follow the error pointer into the IR. A missing pointer is not the root. Reuse fields already retrieved. Query missing fields on the component that owns them. For Path step kinds inside a Grid, run `retikz schema core path --path children.kind --json` rather than following `children.child.children.kind` from Grid.
- **Schema queries:** use dotted field names without array indices. Comma-separate fields or repeat `--path` on one component, or query multiple components with `retikz schema <package> <c1> <c2> --json`. Resolve `$ref` from `data.schema` (or each entry under `data.paths` / `data.schemas`), keep local descriptions alongside `allOf`, and stop at recursive references.
- **Unavailable output:** run `retikz doctor --json`. Native Canvas provides PNG and accurate text metrics. With `data.measurer: "fallback"`, SVG uses estimated metrics. For PNG or native metrics, install the matching optional dependencies and recheck.

Render accepts `--theme light|dark` (or another registered theme), PNG also accepts `--dpr` and `--bg`. Use `-` for UTF-8 JSON on stdin.
