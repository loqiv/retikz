---
name: retikz-tex
description: Typeset formulas (公式), LaTeX and mixed prose/math in Retikz JSON scenes using the optional TeX engine and the installed CLI.
---

Use Core for nodes and geometry. Keep a short expression inside prose in **one text string**: `"text": "Area $A=\\pi r^2$."`. In JSON a TeX backslash is written twice. For an equation on its own, place a separate node and use display metrics: `"text": "$$A=\\frac{b h}{2}$$"`. Double dollars select display metrics; they do not insert a line break.

To mix explicit text and math segments, put the following node in the scene's `children`. Omit dollar delimiters inside `tex`:

```json
{ "type": "node", "position": [100, 40], "text": [{ "segments": [{ "text": "Area " }, { "tex": "\\pi r^2" }] }] }
```

The [circle example](examples/showcase.json) uses inline and display math in strings. Leave extra vertical space for tall fractions, matrices, roots and limits. Keep descriptive prose outside math mode. For a matrix, start with standard row spacing: extra spacing can produce an unsupported nested SVG viewport in MathJax's output.

When a formula refers to a drawn object, match the relevant term to the object's stroke or label. For example, `"text": "$$v={\\color{#067369}a}+b$$"` pairs just the term `a` with a teal arrow labeled `a`. Keep the braces around the colored term so the rest of the formula retains its color. In a matrix, group each entry separately; keep the whole matrix in one TeX expression.

Install a CLI-compatible `@retikz/tex` and its optional engine `mathjax-full@3` in the project. Render directly with `--tex` to check and typeset formulas:

```sh
retikz render scene.json --tex -o figure.svg --json
```

For a check without an image, use `retikz validate scene.json --tex --json` instead. Use `.png` for Canvas. `doctor --json` reports `data.tex`; PNG independently requires `data.png`. Without `--tex`, dollar delimiters in strings remain literal; an explicit `tex` segment is skipped with warning `TEX_LOWERER_MISSING`.

With `--tex`, exit 4 (`TEX_UNAVAILABLE`) means the optional engine could not initialize; exit 3 with `TEX_INVALID` or `TEXT_TEX_PARSE_ERROR` means to fix the LaTeX or its delimiters. Query Core for text fields, not `schema tex`. Check the delivered image for baseline alignment, clipping and the actual grouping of fractions or radicals.

For application code instead of the CLI, await `createMathJaxLowerTex({ profile: 'math' })` from `@retikz/tex` and inject the returned synchronous `lowerTex` in compile options. React clients can use `useLowerTex` from `@retikz/tex/react`; pass its lowerer to `Layout` only when the hook is ready.
