# @retikz/cli

A Node.js host for Retikz scenes. Install the package to get the `retikz` command.

For Core drawings, start with the scene and export commands in `node_modules/@retikz/core/skills/retikz-core/SKILL.md`. The CLI registers Extension shapes, boundaries, arrows, marks, clips, patterns and ribbon paths by default. For recipes including JSON animation tracks, install the matching `@retikz/extension` directly and open `node_modules/@retikz/extension/skills/retikz-extension/SKILL.md`.

For measured paths, guides, legends, surfaces, collections and cards, the CLI registers Standard composites. Install the matching `@retikz/standard` directly to read `node_modules/@retikz/standard/skills/retikz-standard/SKILL.md`.

The CLI also registers Layout's Flex, Grid, Overlay and Track containers for validation and rendering. To read their placement guide, install `@retikz/layout` directly at the version shown by `retikz doctor --json` and open `node_modules/@retikz/layout/skills/retikz-layout/SKILL.md`.

Run only the queries you need. CLI `schema` output is capped at a hard 32,000-character limit—exceeding it fails with exit code `2` so you must narrow the query with `--path` / `--depth`. Use `describeSchema()` in the Node API whenever you need complete schemas programmatically.

```sh
retikz doctor --json
retikz schema
retikz schema core
retikz schema extension star-shape ribbon-width
retikz schema standard tree classBlock
retikz schema layout
retikz schema layout grid --path "columns,children.column"
retikz schema core node --path style.font --depth 0
retikz schema core node
retikz schema core node path
retikz schema core node --path style.font
retikz schema core node --path style.font --path layout
retikz schema core node --path style --depth 2
retikz render scene.json -o figure.svg --theme dark --json
retikz render scene.json -o figure.png --dpr 2 --bg white --json
retikz render scene.json -o figure.svg -o preview.png --bg white --json
```

Run `render` directly for an image. It validates and compiles the scene once before export, and accepts repeated `-o` flags to write multiple SVG/PNG outputs from that single compilation (if any target fails to render, no output file is replaced). On failure, check the nonzero exit code and the `errors` in the JSON receipt; an earlier output file may still exist. Use `retikz validate scene.json --json` only to check the scene without exporting it.

Component queries show one property level by default. Use a dotted author field path to start at a nested field, or comma-separate / repeat `--path` to inspect multiple fields of one component in a single call (`data.paths`). Pass multiple component names (`retikz schema core node path`) to inspect several components at once (`data.schemas`, cannot be combined with `--path`). Depth counts object properties, not references or union branches. Use `--depth 0` only when you need the complete schema for the selected component or field; bounded views are for discovery, not validation. The same options are available in `describeSchema`: `describeSchema("core", "node", { path: "style.font", depth: 1 })`, `describeSchema("core", "node", { paths: ["style.font", "layout"] })`, or `describeSchema("core", ["node", "path"])`.

For a runnable scene, use the example in the retikz-core Skill shipped with @retikz/core. Pass `--theme light|dark` on `render` to override the scene's theme mode; omitting `--theme` keeps the IR's own `theme.mode` (defaulting to `light`). The optional `@napi-rs/canvas` dependency is normally installed automatically. When available it measures text for both SVG and PNG; otherwise SVG uses estimated metrics. PNG requires a working native backend. Check `data.measurer` with `retikz doctor --json`. Pass `--json` for one receipt on stdout; exit codes: 0 success, 1 unexpected failure, 2 usage, 3 input, 4 required package or Canvas unavailable, 5 file I/O.

Register only the [retikz Skill](skills/retikz/SKILL.md) with your agent host. Installing the npm package does not register it automatically. Leave domain Skills in their installed packages so the agent can open them on demand through this entry.

For multiple outputs in one process, import `describeSchema`, `prepareDiagram`, `renderPrepared` (SVG), `renderPng`, `renderSvg`, `RetikzCliError`, `RetikzCliErrorCode`, and `isRetikzCliError` from `@retikz/cli` and reuse the prepared scene.

For formulas, install `@retikz/tex` within the CLI’s peer dependency range and `mathjax-full@3` in the same project. See `node_modules/@retikz/tex/skills/retikz-tex/SKILL.md` for formula syntax. With a project-local CLI, run `pnpm exec retikz doctor --json` and check `data.tex`. Use `render --tex` for export or `validate --tex` for checks only. Missing or unusable TeX support exits 4; malformed formulas exit 3 without replacing the output.
