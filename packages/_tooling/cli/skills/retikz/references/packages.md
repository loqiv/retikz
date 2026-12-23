# Packages and commands

## `core` (`@retikz/core`)

Kernel scenes and built-in drawing elements.

`retikz schema core --json` lists names; `retikz schema core node --json` (or `node path` for batch) lists direct fields; repeat `--path style.font --path layout` (or quote `--path "style.font,layout"`) to batch-query nested fields.

## `extension` (`@retikz/extension`)

Shapes, boundaries, arrows, marks, clips, patterns, ribbons and animation recipes. See `node_modules/@retikz/extension/skills/retikz-extension/SKILL.md`.

`retikz schema extension` lists provider inputs, e.g. `retikz schema extension star-shape`. Shared paints, arrows and animation tracks use Core. `validate` and `render` register the definitions automatically.

## `layout` (`@retikz/layout`)

Automatic arrangement in rows, grids, layers and aligned lists. See `node_modules/@retikz/layout/skills/retikz-layout/SKILL.md`.

`retikz schema layout` lists containers. Use `retikz schema layout grid --path columns` for column sizes. `validate` and `render` accept containers directly.

## `standard` (`@retikz/standard`)

Measured paths, guides, legends, surfaces, data structures and cards. Read `node_modules/@retikz/standard/skills/retikz-standard/SKILL.md`. Use `retikz schema standard tree classBlock` for author inputs. Standard grid draws lines; Layout grid places children. Validation and rendering register both.

## `tex` (`@retikz/tex`)

Optional formula typesetting (公式 / LaTeX).

`retikz render scene.json --tex -o figure.svg --json` enables typesetting. Query formula fields in Core.

## Check the installation

Use `retikz doctor --json` to inspect installed versions and backends. `render` validates before exporting. For checks without export, use `retikz validate scene.json --json` (add `--tex` for formulas). Schema lookup does not install packages or register providers.

## Output options

Request SVG and Canvas together with `-o figure.svg -o preview.png --bg white`. PNG uses Canvas with DPR 1 for frame pixels. Remove temporary preview files when not requested.

## Diagnose a problem

- **Unknown field:** follow the error pointer into the IR. A missing pointer is not the root. Reuse fields already retrieved. Query missing fields on the component that owns them. For Path step kinds inside a Grid, run `retikz schema core path --path children.kind --json` rather than following `children.child.children.kind` from Grid.
- **Schema queries:** use dotted field names without array indices. Comma-separate fields or repeat `--path` on one component, or query multiple components with `retikz schema <package> <c1> <c2> --json`. Resolve `$ref` from `data.schema` (or each entry under `data.paths` / `data.schemas`), keep local descriptions alongside `allOf`, and stop at recursive references.
- **Unavailable output:** run `retikz doctor --json`. Native Canvas provides PNG and accurate text metrics. With `data.measurer: "fallback"`, SVG uses estimated metrics. For PNG or native metrics, install the matching optional dependencies and recheck.

Render accepts `--theme light|dark` (or another registered theme), PNG also accepts `--dpr` and `--bg`. Use `-` for UTF-8 JSON on stdin.
