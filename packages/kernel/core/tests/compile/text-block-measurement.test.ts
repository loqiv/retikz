import { describe, expect, it } from 'vitest';

import type { InputTextBlockMeasurement, IRNode, LoweredTex, TexLowerer, TextMeasurer } from '../../src';
import {
  DEFAULT_FONT_SIZE,
  isContractViolationError,
  isFatalProbeError,
  measureNodeBody,
  measureTextBlock,
  resolveBoundaryRegistry,
  resolveNode,
  resolvePatternRegistry,
  resolveShapeRegistry,
  RetikzCoreError,
  RetikzCoreErrorCode,
  ThemeMode,
} from '../../src';
import { mergeScopeDefaults } from '../../src/resolve/style';

const deterministicMeasurer: TextMeasurer = (text, font) => ({
  width: [...new Intl.Segmenter().segment(text)].length * font.size * 0.5,
  height: font.size,
  ascent: font.size * 0.8,
  descent: font.size * 0.2,
});

const shapeRegistry = resolveShapeRegistry();
const patternRegistry = resolvePatternRegistry();
const boundaryRegistry = resolveBoundaryRegistry();

const measureEquivalentNodeContent = (
  input: InputTextBlockMeasurement,
  options: {
    measureText?: TextMeasurer;
    lowerTex?: TexLowerer;
    rootFontSize?: number;
    scopeDefaults?: ReturnType<typeof mergeScopeDefaults>;
  } = {},
) => {
  const measureText = options.measureText ?? deterministicMeasurer;
  const rootFontSize = options.rootFontSize ?? DEFAULT_FONT_SIZE;
  const scopeDefaults = options.scopeDefaults ?? {};
  const node: IRNode = {
    type: 'node',
    position: [0, 0],
    text: input.text,
    style: input.font === undefined ? undefined : { font: input.font },
    layout: {
      padding: 0,
      margin: 0,
      minimumSize: 0,
      ...(input.lineHeight === undefined ? {} : { lineHeight: input.lineHeight }),
      ...(input.maxTextWidth === undefined ? {} : { maxTextWidth: input.maxTextWidth }),
      ...(input.textWrap === undefined ? {} : { textWrap: input.textWrap }),
      ...(input.textOverflow === undefined ? {} : { textOverflow: input.textOverflow }),
    },
  };
  const canon = resolveNode(node, {
    shapeRegistry,
    patternRegistry,
    boundaryRegistry,
    scopeDefaults,
    mode: ThemeMode.Light,
    rootFontSize,
    nodeDistance: 20,
    labelDistance: 6,
    isInlineMathEnabled: options.lowerTex !== undefined,
    round: value => value,
    irPath: ['children', 0],
    warn: () => {},
  });
  const body = measureNodeBody(canon, {
    measureText,
    texLowering: { lowerTex: options.lowerTex, warn: () => {} },
    irPath: ['children', 0],
  });
  return { width: body.content.textWidth, height: body.content.textHeight };
};

describe('Core 原子文本块测量（measureTextBlock）', () => {
  it('纯文本、硬换行、空串与富文本行在相同有效宽度预算下与正式 Node 正文逻辑尺寸严格一致', () => {
    const cases: Array<InputTextBlockMeasurement> = [
      { text: 'Hello' },
      { text: 'Line 1\nLonger Line 2' },
      { text: '' },
      { text: '', font: { size: 12 }, lineHeight: 1 },
      {
        text: [
          'Plain',
          { text: 'Styled line', font: { size: 20, weight: 'bold' } },
          {
            segments: [
              { text: 'Part A', font: { size: 14 } },
              { text: 'Part B', font: { size: 24, family: 'monospace' } },
            ],
          },
        ],
      },
      { text: 'alpha beta gamma delta', maxTextWidth: 45, lineHeight: 22 },
      { text: 'alpha beta gamma delta', maxTextWidth: 45, textWrap: 'nowrap' },
      {
        text: 'alpha beta gamma delta',
        maxTextWidth: 45,
        textOverflow: { mode: 'ellipsis', maxLines: 2 },
      },
      {
        text: 'alpha beta gamma delta',
        maxTextWidth: 45,
        textOverflow: { mode: 'clip', maxLines: 1 },
      },
      {
        text: 'alpha beta gamma delta',
        maxTextWidth: 45,
        textOverflow: { mode: 'trim', maxLines: 1 },
      },
    ];

    for (const input of cases) {
      const actual = measureTextBlock(input, { measureText: deterministicMeasurer });
      const expected = measureEquivalentNodeContent(input);
      expect(actual).toEqual(expected);
    }

    const emptySmallLineHeight = measureTextBlock(
      { text: '', font: { size: 12 }, lineHeight: 1 },
      { measureText: deterministicMeasurer },
    );
    expect(emptySmallLineHeight).toEqual({ width: 0, height: 12 });
  });

  it('区分显式覆盖、Scope 默认继承（含字体逐字段合并与 textOverflow 整项覆盖）与缺省回退三档', () => {
    const scopeDefaults = mergeScopeDefaults({
      node: {
        style: { font: { family: 'serif', size: 20, weight: 'bold', style: 'italic' } },
        layout: {
          lineHeight: 30,
          maxTextWidth: 50,
          textWrap: 'nowrap',
          textOverflow: { mode: 'ellipsis', maxLines: 1 },
        },
      },
    });
    const measureText: TextMeasurer = (text, font) => {
      const factor =
        (font.family === 'serif' ? 1.5 : 1) * (font.weight === 700 ? 1.2 : 1) * (font.style === 'italic' ? 1.1 : 1);
      return { width: text.length * font.size * 0.5 * factor, height: font.size };
    };

    // 1) 缺省回退（无 scopeDefaults、无显式值，rootFontSize 默认 DEFAULT_FONT_SIZE）
    const fallbackSize = measureTextBlock({ text: 'abcd' }, { measureText });
    expect(fallbackSize).toEqual({
      width: 4 * DEFAULT_FONT_SIZE * 0.5,
      height: DEFAULT_FONT_SIZE * 1.2,
    });

    // 2) Scope 默认继承 + 字体逐字段覆盖（仅覆写 size，其余 family/weight/style 仍继承 scopeDefaults）
    const partialFontOverride = measureTextBlock(
      { text: 'ab cd ef', font: { size: 10 } },
      { measureText, scopeDefaults },
    );
    expect(partialFontOverride).toEqual(
      measureEquivalentNodeContent({ text: 'ab cd ef', font: { size: 10 } }, { measureText, scopeDefaults }),
    );
    const fullPlainFont = measureTextBlock(
      { text: 'ab cd ef', font: { size: 10, family: 'sans-serif', weight: 400, style: 'normal' } },
      { measureText, scopeDefaults },
    );
    expect(partialFontOverride.width).not.toBe(fullPlainFont.width);

    // 3) 显式 textOverflow 整项覆盖（不继承 scopeDefaults.textOverflow.maxLines）
    const inheritedOverflow = measureTextBlock(
      { text: 'line1\nline2', textWrap: 'wrap', maxTextWidth: 200 },
      { measureText, scopeDefaults },
    );
    const overriddenOverflow = measureTextBlock(
      { text: 'line1\nline2', textWrap: 'wrap', maxTextWidth: 200, textOverflow: { mode: 'clip' } },
      { measureText, scopeDefaults },
    );
    expect(inheritedOverflow.height).toBe(30);
    expect(overriddenOverflow.height).toBe(60);

    // 4) 显式 rootFontSize 影响预设与 rem
    const root10 = measureTextBlock({ text: 'a', font: { size: '2rem' } }, { measureText, rootFontSize: 10 });
    const root20 = measureTextBlock({ text: 'a', font: { size: '2rem' } }, { measureText, rootFontSize: 20 });
    expect(root20.width).toBe(root10.width * 2);
  });

  it('块、行、片段与公式的相对字号按 ADR 各级基准解析', () => {
    const scopeDefaults = mergeScopeDefaults({ node: { style: { font: { size: 24 } } } });
    const recordedSizes: Array<number> = [];
    const measureText: TextMeasurer = (text, font) => {
      recordedSizes.push(font.size);
      return { width: text.length * font.size, height: font.size };
    };
    const recordedTexSizes: Array<number> = [];
    const lowerTex: TexLowerer = (_content, { fontSize }) => {
      recordedTexSizes.push(fontSize);
      return { paths: [], width: fontSize, height: fontSize, depth: 0 };
    };

    const input: InputTextBlockMeasurement = {
      font: { size: '2em' }, // 相对 rootFontSize=16 -> 32（不以 scopeDefaults.font.size=24 二次相乘）
      text: [
        {
          font: { size: '0.5em' }, // 相对块字号 32 -> 16
          segments: [
            { text: 'a', font: { size: '1.5em' } }, // 相对行字号 16 -> 24
            { tex: 'x', fontSize: '0.75em' }, // 相对行字号 16 -> 12
            { text: 'b', font: { size: '2rem' } }, // 相对 rootFontSize=16 -> 32
          ],
        },
      ],
    };

    const actual = measureTextBlock(input, { measureText, lowerTex, rootFontSize: 16, scopeDefaults });
    expect(recordedSizes).toEqual([24, 32]);
    expect(recordedTexSizes).toEqual([12]);
    expect(actual).toEqual(
      measureEquivalentNodeContent(input, { measureText, lowerTex, rootFontSize: 16, scopeDefaults }),
    );
  });

  it('视觉中性忽略行与片段上的上下文颜色和透明度，并在彩色异样式 ellipsis 非线性字距下按 ADR 边界合并测量', () => {
    const input: InputTextBlockMeasurement = {
      text: [
        { text: 'Numeric fill', fill: 50, opacity: 0.4 },
        {
          fill: 30,
          opacity: 0.6,
          segments: [
            { text: 'Seg', fill: 80, opacity: 0.5 },
            { tex: 'x', fill: 60, opacity: 0.7 },
          ],
        },
      ],
    };
    const lowerTex: TexLowerer = () => ({ paths: [], width: 10, height: 10, depth: 2 });
    const neutral = measureTextBlock(input, { measureText: deterministicMeasurer, lowerTex });
    const plain = measureTextBlock(
      {
        text: ['Numeric fill', { segments: [{ text: 'Seg' }, { tex: 'x' }] }],
      },
      { measureText: deterministicMeasurer, lowerTex },
    );
    expect(neutral).toEqual(plain);

    // 锁定 ADR 已知边界：非加性 kerning 下彩色异样式末尾片段与 '…' 在 measureTextBlock 中合并测量
    const kerningMeasurer: TextMeasurer = text => {
      const widths: Record<string, number> = { ab: 14, a: 7, '…': 4, 'a…': 9 };
      return { width: widths[text] ?? text.length * 7, height: 10 };
    };
    const coloredEllipsis = measureTextBlock(
      {
        text: [{ segments: [{ text: 'ab', fill: '#ff0000' }] }],
        maxTextWidth: 10,
        textOverflow: { mode: 'ellipsis', maxLines: 1 },
      },
      { measureText: kerningMeasurer },
    );
    expect(coloredEllipsis.width).toBe(9);
  });

  it('区分省略 lowerTex（字符串保留原文、显式 IRMathSegment 跳过）、有效 lowerTex（含 paths: []）与 lowerTex 返回 null', () => {
    const fixed: TextMeasurer = text => ({ width: text.length * 10, height: 10 });

    // 1) 省略 lowerTex：字符串 '$x$' 与 '$$x$$' 按纯文字保留原文测量
    const literalInline = measureTextBlock({ text: '$x$' }, { measureText: fixed });
    const literalDisplay = measureTextBlock({ text: '$$x$$' }, { measureText: fixed });
    expect(literalInline.width).toBe(30);
    expect(literalDisplay.width).toBe(50);

    // 2) 省略 lowerTex：显式 IRMathSegment 静默跳过，且不因跳过空片段抬高同行高度
    const compactMeasurer: TextMeasurer = text => ({ width: text.length * 4, height: 2 });
    const explicitSkippedInput: InputTextBlockMeasurement = {
      text: [{ segments: [{ text: 'A' }, { tex: 'x' }] }],
      lineHeight: 1,
    };
    expect(measureTextBlock(explicitSkippedInput, { measureText: compactMeasurer })).toEqual({ width: 4, height: 2 });
    expect(measureTextBlock(explicitSkippedInput, { measureText: compactMeasurer })).toEqual(
      measureEquivalentNodeContent(explicitSkippedInput, { measureText: compactMeasurer }),
    );

    // 3) 注入 lowerTex 且返回 paths: [] 但具正逻辑尺寸：贡献逻辑宽高（文本 ascent=5/descent=5 与公式 above=22/depth=4 基线对齐 → 高 27）
    const logicalTex: TexLowerer = () => ({ paths: [], width: 42, height: 26, depth: 4 });
    const withInlineTex = measureTextBlock({ text: 'A$x$' }, { measureText: fixed, lowerTex: logicalTex });
    const withExplicitTex = measureTextBlock(
      { text: [{ segments: [{ text: 'A' }, { tex: 'x' }] }] },
      { measureText: fixed, lowerTex: logicalTex },
    );
    expect(withInlineTex).toEqual({ width: 52, height: 27 });
    expect(withExplicitTex).toEqual({ width: 52, height: 27 });

    // 4) 注入 lowerTex 返回 null：字符串公式与显式公式均静默跳过，且不抬高同行高度
    const nullTex: TexLowerer = () => null;
    const inlineNullInput: InputTextBlockMeasurement = { text: 'A$x$', lineHeight: 1 };
    expect(measureTextBlock(inlineNullInput, { measureText: compactMeasurer, lowerTex: nullTex })).toEqual({
      width: 4,
      height: 2,
    });
    expect(measureTextBlock(inlineNullInput, { measureText: compactMeasurer, lowerTex: nullTex })).toEqual(
      measureEquivalentNodeContent(inlineNullInput, { measureText: compactMeasurer, lowerTex: nullTex }),
    );
    expect(measureTextBlock(explicitSkippedInput, { measureText: compactMeasurer, lowerTex: nullTex })).toEqual({
      width: 4,
      height: 2,
    });
    expect(measureTextBlock(explicitSkippedInput, { measureText: compactMeasurer, lowerTex: nullTex })).toEqual(
      measureEquivalentNodeContent(explicitSkippedInput, { measureText: compactMeasurer, lowerTex: nullTex }),
    );
  });

  it('非法输入按契约抛出 RetikzCoreError(Resolve)', () => {
    const invalidInputs: Array<{ input: InputTextBlockMeasurement; rootFontSize?: number }> = [
      { input: { text: [] } },
      { input: { text: 'a', lineHeight: 0 } },
      { input: { text: 'a', lineHeight: -4 } },
      { input: { text: 'a', lineHeight: Number.NaN } },
      { input: { text: 'a', maxTextWidth: 0 } },
      { input: { text: 'a', maxTextWidth: Number.POSITIVE_INFINITY } },
      { input: { text: 'a', textOverflow: { mode: 'ellipsis', maxLines: 0 } } },
      { input: { text: 'a', textOverflow: { mode: 'ellipsis', maxLines: -1 } } },
      { input: { text: 'a', textOverflow: { mode: 'ellipsis', maxLines: 1.5 } } },
      { input: { text: 'a', textOverflow: { mode: 'ellipsis', maxLines: 2 ** 53 } } },
      { input: { text: 'a', font: { size: 0 } } },
      { input: { text: 'a', font: { size: -10 } } },
      { input: { text: 'a', font: { size: '0em' } } },
      { input: { text: 'a', font: { size: '-1rem' } } },
      { input: { text: 'a', font: { size: 'bad-unit' as never } } },
      { input: { text: [{ text: 'a', font: { size: 0 } }] } },
      { input: { text: [{ segments: [{ text: 'a', font: { size: -1 } }] }] } },
      { input: { text: [{ segments: [{ tex: 'x', fontSize: 0 }] }] } },
      { input: { text: 'a' }, rootFontSize: 0 },
      { input: { text: 'a' }, rootFontSize: Number.NaN },
    ];

    for (const { input, rootFontSize } of invalidInputs) {
      let caught: unknown;
      try {
        measureTextBlock(input, { measureText: deterministicMeasurer, rootFontSize });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(RetikzCoreError);
      expect((caught as RetikzCoreError).code).toBe(RetikzCoreErrorCode.Resolve);
    }
  });

  it('区分宿主普通异常透传、反射异常保留 cause、非法度量/TeX 输出与最终高度溢出', () => {
    // 1) measureText 与 lowerTex 普通异常原样透传同一 Error 实例（非 ContractViolation）
    const measureError = new Error('ordinary measureText failure');
    let caughtMeasure: unknown;
    try {
      measureTextBlock(
        { text: 'a' },
        {
          measureText: () => {
            throw measureError;
          },
        },
      );
    } catch (error) {
      caughtMeasure = error;
    }
    expect(caughtMeasure).toBe(measureError);
    expect(isContractViolationError(caughtMeasure)).toBe(false);

    const texError = new Error('ordinary lowerTex failure');
    let caughtTex: unknown;
    try {
      measureTextBlock(
        { text: [{ segments: [{ tex: 'x' }] }] },
        {
          measureText: deterministicMeasurer,
          lowerTex: () => {
            throw texError;
          },
        },
      );
    } catch (error) {
      caughtTex = error;
    }
    expect(caughtTex).toBe(texError);
    expect(isContractViolationError(caughtTex)).toBe(false);

    // 2) measureText 反射 getter 抛错与非法度量抛致命 ContractViolation（反射保留 cause）
    const getterCause = new Error('hostile metrics getter');
    const hostileMetrics = Object.defineProperty({ height: 10 }, 'width', {
      enumerable: true,
      get() {
        throw getterCause;
      },
    }) as ReturnType<TextMeasurer>;
    let caughtMetricsGetter: unknown;
    try {
      measureTextBlock({ text: 'a' }, { measureText: () => hostileMetrics });
    } catch (error) {
      caughtMetricsGetter = error;
    }
    expect(isContractViolationError(caughtMetricsGetter)).toBe(true);
    expect(isFatalProbeError(caughtMetricsGetter)).toBe(true);
    expect((caughtMetricsGetter as RetikzCoreError).cause).toBe(getterCause);

    for (const badMetrics of [
      { width: -1, height: 10 },
      { width: Number.NaN, height: 10 },
      { width: 10, height: Number.POSITIVE_INFINITY },
      { width: 10, height: 10, ascent: Number.MAX_VALUE, descent: Number.MAX_VALUE },
    ]) {
      let caught: unknown;
      try {
        measureTextBlock({ text: 'a' }, { measureText: () => badMetrics });
      } catch (error) {
        caught = error;
      }
      expect(isContractViolationError(caught)).toBe(true);
      expect(isFatalProbeError(caught)).toBe(true);
    }

    // 3) lowerTex 反射 getter、非 JSON 字段与缺失必填尺寸抛致命 ContractViolation
    const texGetterCause = new Error('hostile tex getter');
    const hostileTex = Object.defineProperty({ paths: [], height: 10, depth: 2 }, 'width', {
      enumerable: true,
      get() {
        throw texGetterCause;
      },
    }) as unknown as LoweredTex;
    let caughtTexGetter: unknown;
    try {
      measureTextBlock(
        { text: [{ segments: [{ tex: 'x' }] }] },
        { measureText: deterministicMeasurer, lowerTex: () => hostileTex },
      );
    } catch (error) {
      caughtTexGetter = error;
    }
    expect(isContractViolationError(caughtTexGetter)).toBe(true);
    expect(isFatalProbeError(caughtTexGetter)).toBe(true);
    expect((caughtTexGetter as RetikzCoreError).cause).toBe(texGetterCause);

    const invalidTexPayloads: Array<unknown> = [
      { paths: [], width: 10, height: 10, depth: 2, extra: () => {} },
      { paths: Object.assign([], { extra: () => 0 }), width: 10, height: 10, depth: 2 },
      { paths: [], width: undefined, height: 10, depth: 2 },
      { paths: [], width: 10, height: undefined, depth: 2 },
      { paths: [], width: 10, height: 10, depth: undefined },
      { paths: [], width: 10, height: 8, depth: 9 },
      {
        paths: [{ commands: [], fill: { kind: 'none' }, stroke: { kind: 'currentColor' }, strokeWidth: -1 }],
        width: 10,
        height: 8,
        depth: 2,
      },
    ];
    for (const payload of invalidTexPayloads) {
      let caught: unknown;
      try {
        measureTextBlock(
          { text: [{ segments: [{ tex: 'x' }] }] },
          { measureText: deterministicMeasurer, lowerTex: () => payload as LoweredTex },
        );
      } catch (error) {
        caught = error;
      }
      expect(isContractViolationError(caught)).toBe(true);
      expect(isFatalProbeError(caught)).toBe(true);
    }

    // 4) 最终累积高度溢出（两行 lineHeight = Number.MAX_VALUE）抛致命 ContractViolation
    let caughtOverflow: unknown;
    try {
      measureTextBlock({ text: 'a\nb', lineHeight: Number.MAX_VALUE }, { measureText: deterministicMeasurer });
    } catch (error) {
      caughtOverflow = error;
    }
    expect(isContractViolationError(caughtOverflow)).toBe(true);
    expect(isFatalProbeError(caughtOverflow)).toBe(true);
  });

  it('纯查询不改写包含行与片段样式的输入对象', () => {
    const input: InputTextBlockMeasurement = {
      font: { size: '1.5em', family: 'serif' },
      lineHeight: 24,
      maxTextWidth: 120,
      textWrap: 'wrap',
      textOverflow: { mode: 'ellipsis', maxLines: 2 },
      text: [
        { text: 'First', fill: 40, opacity: 0.5, font: { weight: 'bold' } },
        {
          fill: 60,
          opacity: 0.8,
          segments: [
            { text: 'Second', fill: '#123456', opacity: 0.7, font: { style: 'italic' } },
            { tex: 'x', fontSize: '1.2em', fill: 50, opacity: 0.9 },
          ],
        },
      ],
    };
    const snapshot = structuredClone(input);

    measureTextBlock(input, {
      measureText: deterministicMeasurer,
      lowerTex: () => ({ paths: [], width: 10, height: 12, depth: 2 }),
    });

    expect(input).toEqual(snapshot);
  });
});
