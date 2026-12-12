# Packages and commands

| Package                 | Contents                                     | Supported commands                                                                                                                                |
| ----------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core` (`@retikz/core`) | Kernel scenes and built-in drawing elements. | `retikz schema core` lists names; `retikz schema core node` lists direct node fields; add `--path style.font` for font fields.                    |
| `tex` (`@retikz/tex`)   | Optional formula typesetting (公式 / LaTeX). | `retikz validate scene.json --tex`, `retikz render scene.json --tex -o figure.svg`; formula fields belong to Core, not a separate schema catalog. |

Use `retikz doctor --json` to inspect installed versions and backends. Use `retikz validate scene.json` for the entire scene and `retikz render scene.json -o drawing.svg` for SVG (or PNG with native Canvas). Schema lookup does not install packages or register providers.
