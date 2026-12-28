import type { CanonicalTheme, InputTextBlockMeasurement, TextBlockMetrics, TextMeasurer } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import {
  DEFAULT_CANONICAL_THEME,
  createContractViolationError,
  mergeFont,
  resolveFont,
  resolveTextBlock,
} from '../../resolve';
import type { LabelTextColorSource, MergedStyleDefaults, TextLineColorSource } from '../../resolve';
import type { IRTextBlock } from '../../schemas';
import { layoutTextBlock } from './layout';
import type { TexLowerer } from './tex';

/** 原子文本块测量阶段所需的宿主测量、公式降级与作用域默认上下文 */
export type TextBlockMeasureContext = Readonly<{
  /** 底层单段纯文本测量函数 */
  measureText: TextMeasurer;
  /** 可选 LaTeX 行内公式降级函数；省略时不解析 `$...$` 简写并跳过公式片段 */
  lowerTex?: TexLowerer;
  /** 字号预设与 `rem` 的基准字号；省略时使用 `theme.tokens.font.size`（默认 `DEFAULT_FONT_SIZE`） */
  rootFontSize?: number;
  /** 当前场景生效的全局主题（用于解析 `$font.*`、缺省基准字号与行高倍率） */
  theme?: CanonicalTheme;
  /** 当前作用域合并后的默认值；省略时回退 `theme.defaults`，仅消费其中的 `node.style.font` 与 `node.layout` 文本排版字段 */
  scopeDefaults?: MergedStyleDefaults;
}>;

/** 校验配置数值为正有限数 */
const assertPositiveFinite = (value: number, label: string): void => {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `measureTextBlock: ${label} must be a positive finite number, got ${String(value)}.`,
    );
  }
};

/** 剥离行与片段上的颜色与透明度，仅保留影响排版的文本与字体字段 */
const neutralizeTextBlock = (text: IRTextBlock): LabelTextColorSource => {
  if (typeof text === 'string') return text;
  if (text.length === 0) {
    throw new RetikzCoreError(RetikzCoreErrorCode.Resolve, 'measureTextBlock: text line array must not be empty.');
  }

  return text.map((line): TextLineColorSource => {
    if (typeof line === 'string') return line;
    if ('segments' in line) {
      return {
        ...(line.font === undefined ? {} : { font: line.font }),
        segments: line.segments.map(segment =>
          'tex' in segment
            ? {
                tex: segment.tex,
                ...(segment.fontSize === undefined ? {} : { fontSize: segment.fontSize }),
                ...(segment.displayMode === undefined ? {} : { displayMode: segment.displayMode }),
              }
            : {
                text: segment.text,
                ...(segment.font === undefined ? {} : { font: segment.font }),
              },
        ),
      };
    }

    return {
      text: line.text,
      ...(line.font === undefined ? {} : { font: line.font }),
    };
  });
};

/**
 * 按 Core 文本解析与排版语义无副作用测量文本块的逻辑宽高
 * @description 合并当前作用域默认节点字体与文本排版配置，支持多行、富文本分段、内联 TeX、自动折行与溢出策略，按视觉中性忽略颜色与透明度且不发射诊断告警
 * @param input 待测量的文本块及可选字体与排版覆盖
 * @param context 宿主文本测量、可选公式降级、根字号与作用域默认上下文
 * @returns 排版后的未旋转逻辑宽高 `{ width, height }`
 * @throws 输入非法（空行数组、非正/非有限配置数值、非法字号或 `rootFontSize`）时抛出 `RetikzCoreError`（`Resolve`）；宿主返回非法度量/TeX 结构或最终尺寸溢出时抛出致命 `RetikzCoreError`（`ContractViolation`）；宿主普通执行异常原样透传
 */
export const measureTextBlock = (
  input: InputTextBlockMeasurement,
  context: TextBlockMeasureContext,
): TextBlockMetrics => {
  const theme = context.theme ?? DEFAULT_CANONICAL_THEME;
  const fontTokens = theme.tokens.font;
  const rootFontSize = context.rootFontSize ?? fontTokens.size;
  const nodeDefaults = (context.scopeDefaults ?? theme.defaults).node;
  const lineHeight = input.lineHeight ?? nodeDefaults?.layout.lineHeight;
  const maxTextWidth = input.maxTextWidth ?? nodeDefaults?.layout.maxTextWidth;
  const textWrap = input.textWrap ?? nodeDefaults?.layout.textWrap;
  const textOverflow = input.textOverflow ?? nodeDefaults?.layout.textOverflow;

  if (lineHeight !== undefined) assertPositiveFinite(lineHeight, 'lineHeight');
  if (maxTextWidth !== undefined) assertPositiveFinite(maxTextWidth, 'maxTextWidth');
  if (
    textOverflow?.maxLines !== undefined &&
    (!Number.isSafeInteger(textOverflow.maxLines) || textOverflow.maxLines <= 0)
  ) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Resolve,
      `measureTextBlock: textOverflow.maxLines must be a positive safe integer, got ${String(textOverflow.maxLines)}.`,
    );
  }

  const mergedFont = mergeFont(nodeDefaults?.style.font, input.font);
  const baseFont = resolveFont(mergedFont, {
    rootFontSize,
    inheritedFont: { size: rootFontSize },
    fontTokens,
  });

  const neutralText = neutralizeTextBlock(input.text);
  const block = resolveTextBlock(
    { text: neutralText, lineHeight, maxTextWidth, textWrap, textOverflow },
    {
      rootFontSize,
      inheritedFont: baseFont,
      isInlineMathEnabled: context.lowerTex !== undefined,
      fontTokens,
      lineHeightFactor: fontTokens.lineHeight,
    },
  );

  const laid = layoutTextBlock(
    block.lines,
    {
      lineHeight: block.lineHeight,
      maxTextWidth: block.maxTextWidth,
      textWrap: block.textWrap,
      textOverflow: block.textOverflow,
    },
    {
      font: block.font,
      measureText: context.measureText,
      lowerTex: context.lowerTex,
    },
  );

  if (!Number.isFinite(laid.width) || laid.width < 0 || !Number.isFinite(laid.height) || laid.height < 0) {
    throw createContractViolationError(
      `measureTextBlock produced invalid logical dimensions (${String(laid.width)}×${String(laid.height)}).`,
    );
  }

  return { width: laid.width, height: laid.height };
};
