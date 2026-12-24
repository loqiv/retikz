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

Before authoring `$...$` / `tex` segments or passing `--tex`, check `retikz doctor --json` for `data.tex: true` (requires CLI-compatible `@retikz/tex` and optional `mathjax-full@3`). When `data.tex` is `false`, author formulas as Core Unicode or rich text instead of invoking `--tex`. When enabled, render directly with `--tex` to check and typeset formulas:

```sh
retikz render scene.json --tex -o figure.svg --json
```

For a check without an image, use `retikz validate scene.json --tex --json` instead. Use `.png` for Canvas. `doctor --json` reports `data.tex`; PNG independently requires `data.png`. Without `--tex`, dollar delimiters in strings remain literal; an explicit `tex` segment is skipped with warning `TEX_LOWERER_MISSING`.

With `--tex`, exit 4 (`TEX_UNAVAILABLE`) means the optional engine could not initialize; exit 3 with `TEX_INVALID` or `TEXT_TEX_PARSE_ERROR` means to fix the LaTeX or its delimiters. Query Core for text fields, not `schema tex`.

For application code instead of the CLI:

- **One-step factory & profiles**: await `createMathJaxLowerTex({ profile: 'math', onDiagnostic })` from `@retikz/tex` and pass the returned synchronous `lowerTex` in `compile.lowerTex` (`SceneReconciler`, `compileToScene`, or `<Layout compile={{ lowerTex }} />`). Built-in profiles are `'base'` (default) and `'math'` (which already enables all 9 built-in extensions: `ams`, `newcommand`, `boldsymbol`, `braket`, `cancel`, `cases`, `centernot`, `mathtools`, `color`, and ignores `extensions`); to add selected packages on top of `'base'`, pass `{ profile: 'base', extensions: [MathJaxExtension.Ams], onDiagnostic }`.
- **Custom engine injection & caching**: if you manage your own TeX-to-SVG runtime (or share one `createMathJaxEngine()` across lowerers), pass any `{ convert(tex, { display }): string }` engine to `createLowerTex(engine, { onDiagnostic })`. Results are cached for the lifetime of the lowerer instance in an unbounded `Map` keyed deterministically by `(fontSize, displayMode, tex)` (host color is not part of the cache key; `currentColor` resolves at render time).
- **Failure & diagnostic handling**: `createMathJaxEngine()` / `createMathJaxLowerTex()` reject with `RetikzTexError` (`code: RetikzTexErrorCode.MathJax`, original error in `cause`) if initialization fails; `createMathJaxLowerTex()` also reports `{ kind: 'engine-error', source: '', message }` to `onDiagnostic` before rejecting (`createMathJaxEngine()` does not take `onDiagnostic`). Synchronous `lowerTex(...)` never throws engine or SVG errors—it reports `TexLoweringDiagnostic` (`mathjax-error` | `unsupported-svg` | `malformed-svg` | `engine-error`) via `onDiagnostic` and returns `null` so Core emits `TEX_INVALID` and skips only that math segment. Ensure `onDiagnostic` itself does not throw.
- **React clients**: call `useLowerTex(options)` from `@retikz/tex/react`; engines are shared by effective extension set, and pass `state.lowerTex` to `<Layout compile={{ lowerTex }} />` only when `state.status === 'ready'`.
