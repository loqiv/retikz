---
name: retikz
description: Use the installed Retikz CLI to discover schemas and providers, validate and render JSON scenes, and diagnose errors.
---

## Start with the task

Read only permitted packages' `skills/` trees or their matching registered copies, never root READMEs, package metadata, declarations, source or builds. Query schemas only for permitted packages.

For drawings, follow the loaded `retikz-core` Skill or read `node_modules/@retikz/core/skills/retikz-core/SKILL.md`. For measured outlines, grids or axes, legends, framed drawings, arrays, maps, matrices, stacks, queues, parallel chains, trees or structured cards and code diagrams, use `retikz-standard` when permitted: `node_modules/@retikz/standard/skills/retikz-standard/SKILL.md`. For specialized node shapes, ports, arrows, marks, clip windows, patterned fills, ribbon paths or animation recipes, use `retikz-extension` when permitted: `node_modules/@retikz/extension/skills/retikz-extension/SKILL.md`. When permitted, use `retikz-layout` for wrapping labels, panel grids, layered badges or aligned lists with missing values (自动排版). See `node_modules/@retikz/layout/skills/retikz-layout/SKILL.md`. For formulas (公式) or LaTeX, also follow the loaded `retikz-tex` Skill or read `node_modules/@retikz/tex/skills/retikz-tex/SKILL.md` and add `--tex` to the command you run.

Start with the relevant Skill entry, not a batch of references. If it covers the task, draw now. Otherwise open only the topic that answers the missing question. Use the [package reference](references/packages.md) for command or package selection.

Write compact UTF-8 JSON. For an image, run the local `render` command directly: it validates and compiles the scene. Probe the environment only on failure. Use `validate` only to check a scene without writing an image. Example (POSIX):

```sh
./node_modules/.bin/retikz render scene.json -o figure.svg --json
```

PowerShell: `.\node_modules\.bin\retikz.cmd`. Repeat `-o` to emit multiple targets (such as `-o figure.svg -o preview.png --bg white`) in a single compile pass; PNG uses Canvas with DPR 1 for frame pixels. Render only requested formats (remove temporary preview files when not requested). On failure, read `errors` from the JSON receipt, fix the cause and retry the same command. An old output may still exist. On success, use `artifacts` for paths and inspect the drawing.

## Diagnose a problem

- **Unknown field:** follow the error pointer into the IR. A missing pointer is not the root. Reuse fields already retrieved. Query missing fields on the component that owns them. For Path step kinds inside a Grid, run `retikz schema core path --path children.kind --json` rather than following `children.child.children.kind` from Grid.
- **Schema queries:** use dotted field names without array indices. Comma-separate fields or repeat `--path` on one component, or query multiple components with `retikz schema <package> <c1> <c2> --json`. Resolve `$ref` from `data.schema` (or each entry under `data.paths` / `data.schemas`), keep local descriptions alongside `allOf`, and stop at recursive references.
- **Unavailable output:** run `retikz doctor --json`. Native Canvas provides PNG and accurate text metrics. With `data.measurer: "fallback"`, SVG uses estimated metrics. For PNG or native metrics, install the matching optional dependencies and recheck.

Render accepts `--theme light|dark` (or another registered theme), PNG also accepts `--dpr` and `--bg`. Use `-` for UTF-8 JSON on stdin.
