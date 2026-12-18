# Packages and commands

| Package                 | Contents                                     | Supported commands                                                                                                                                                                                                                       |
| ----------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core` (`@retikz/core`) | Kernel scenes and built-in drawing elements. | `retikz schema core --json` lists names; `retikz schema core node --json` (or `node path` for batch) lists direct fields; repeat `--path style.font --path layout` (or quote `--path "style.font,layout"`) to batch-query nested fields. |
| `tex` (`@retikz/tex`)   | Optional formula typesetting (公式 / LaTeX). | `retikz render scene.json --tex -o figure.svg --json`; formula fields belong to Core, not a separate schema catalog.                                                                                                                     |

Use `retikz doctor --json` to inspect installed versions and backends. `render` validates before exporting. For checks without export, use `retikz validate scene.json --json` (add `--tex` for formulas). Schema lookup does not install packages or register providers.
