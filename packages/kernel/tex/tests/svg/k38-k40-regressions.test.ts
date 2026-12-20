import { describe, expect, it, vi } from 'vitest';

import { createLowerTex } from '../../src';
import { lowerMathJaxSvg } from '../../src/svg';

describe('K38–K40 TeX SVG 解析、溢出与视觉属性回归测试', () => {
  describe('K38：按已解析 XML 属性识别 MathJax merror', () => {
    it('单引号与带空格属性均识别为 mathjax-error，而注释中的伪标记不误判', () => {
      const singleQuote = lowerMathJaxSvg(
        "<svg viewBox='0 0 10 10'><g data-mml-node='merror' data-mjx-error='Unknown cs'><path d='M0 0L1 1'/></g></svg>",
        1000,
        '\\bad',
      );
      expect(singleQuote).toEqual({
        ok: false,
        diagnostic: { kind: 'mathjax-error', source: '\\bad', message: 'Unknown cs' },
        isCacheable: true,
      });

      const spaced = lowerMathJaxSvg(
        '<svg viewBox="0 0 10 10"><g data-mml-node = "merror"><path d="M0 0L1 1"/></g></svg>',
        1000,
        '\\spaced',
      );
      expect(spaced).toMatchObject({
        ok: false,
        diagnostic: { kind: 'mathjax-error', source: '\\spaced' },
        isCacheable: true,
      });

      const commented = lowerMathJaxSvg(
        '<svg viewBox="0 0 10 10"><!-- data-mml-node="merror" --><path d="M0 0L1 1"/></svg>',
        1000,
        'x',
      );
      expect(commented.ok).toBe(true);
    });
  });

  describe('K39：派生坐标溢出与越界基线深度拒绝且不缓存为成功', () => {
    it.each([
      ['relative coordinate overflow', '<svg viewBox="0 0 10 10"><path d="M1e308 0 l1e308 0"/></svg>'],
      ['viewBox depth overflow', '<svg viewBox="0 1e308 10 1e308"><path d="M0 0L1 1"/></svg>'],
      ['depth > height', '<svg viewBox="0 1 10 10"><path d="M0 1L1 2"/></svg>'],
      ['depth < 0', '<svg viewBox="0 -20 10 10"><path d="M0 -20L1 -15"/></svg>'],
      [
        'glyph fast-path scaled coordinate overflow',
        '<svg viewBox="0 0 10 10"><g transform="scale(2)"><path data-c="41" d="M1e308 0L1 1"/></g></svg>',
      ],
    ])('%s 返回 malformed-svg 且 createLowerTex 返回 null', (_name, svg) => {
      const diagnostics = vi.fn();
      const lower = createLowerTex({ convert: () => svg }, { onDiagnostic: diagnostics });

      expect(lower({ tex: 'x' }, { fontSize: 1000 })).toBeNull();
      expect(lower({ tex: 'x' }, { fontSize: 1000 })).toBeNull();
      expect(diagnostics).toHaveBeenCalledTimes(2);
      expect(diagnostics.mock.calls[0][0].kind).toBe('malformed-svg');
    });
  });

  describe('K40：不支持的 SVG 视觉与可见性 presentation 属性统一拒绝', () => {
    it.each([
      ['display attribute', '<svg viewBox="0 0 10 10"><path d="M0 0H10V10Z" display="none"/></svg>'],
      ['visibility attribute', '<svg viewBox="0 0 10 10"><g visibility="hidden"><path d="M0 0H10V10Z"/></g></svg>'],
      ['mask attribute', '<svg viewBox="0 0 10 10"><path d="M0 0H10V10Z" mask="url(#m)"/></svg>'],
      ['filter attribute', '<svg viewBox="0 0 10 10"><path d="M0 0H10V10Z" filter="url(#f)"/></svg>'],
      [
        'outer mjx-container style display:none',
        '<mjx-container style="display:none"><svg viewBox="0 0 10 10"><path d="M0 0H10V10Z"/></svg></mjx-container>',
      ],
      [
        'outer mjx-container visibility:hidden',
        '<mjx-container visibility="hidden"><svg viewBox="0 0 10 10"><path d="M0 0H10V10Z"/></svg></mjx-container>',
      ],
    ])('%s 返回 unsupported-svg', (_name, svg) => {
      const result = lowerMathJaxSvg(svg, 1000);
      expect(result).toMatchObject({ ok: false, diagnostic: { kind: 'unsupported-svg' } });
    });

    it('允许 MathJax 块级公式外层 <mjx-container display="true">', () => {
      const result = lowerMathJaxSvg(
        '<mjx-container class="MathJax" jax="SVG" display="true"><svg viewBox="0 0 10 10"><path d="M0 0H10V10Z"/></svg></mjx-container>',
        1000,
      );
      expect(result.ok).toBe(true);
    });
  });
});
