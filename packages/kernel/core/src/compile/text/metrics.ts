import type { TextFont, TextMeasurer } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';

/** 可打印 ASCII 字符（U+0020 至 U+007E）的水平前进量（单位千分之一 em），取自 Adobe Source Sans 3 Regular（3.052R）字形度量 */
const asciiAdvances = [
  200, 289, 426, 497, 497, 824, 609, 249, 303, 303, 418, 497, 249, 311, 249, 350, 497, 497, 497, 497, 497, 497, 497,
  497, 497, 497, 249, 249, 497, 497, 497, 425, 847, 544, 588, 571, 615, 527, 494, 617, 652, 263, 480, 579, 486, 727,
  647, 664, 566, 664, 569, 534, 536, 645, 515, 786, 513, 476, 539, 303, 350, 303, 497, 500, 542, 504, 553, 456, 555,
  496, 292, 504, 544, 246, 247, 495, 255, 829, 547, 542, 555, 555, 347, 419, 338, 544, 467, 719, 446, 467, 425, 303,
  241, 303, 497,
];

const printableAscii = /^[\x20-\x7e]*$/u;
const nonPrinting = /^[\p{Mark}\p{Default_Ignorable_Code_Point}\p{Control}]+$/u;

let cachedGraphemeSegmenter: Intl.Segmenter | undefined;
let cachedWordSegmenter: Intl.Segmenter | undefined;

/** 复用模块级字素分段器，避免每次非 ASCII 文本度量和省略号裁剪都重新构造 */
export const getOrCreateGraphemeSegmenter = (): Intl.Segmenter =>
  (cachedGraphemeSegmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' }));

/** 复用模块级分词分段器，避免每次自动折行都重新构造 */
export const getOrCreateWordSegmenter = (): Intl.Segmenter =>
  (cachedWordSegmenter ??= new Intl.Segmenter(undefined, { granularity: 'word' }));

/** 默认基准字号常量（与内置主题 `theme.tokens.font.size` 基线一致；实际编译解析以当前主题 `theme.tokens.font.size` 为准） */
export const DEFAULT_FONT_SIZE = 16;

/** ascent 近似占 fontSize 比例（基线之上） */
export const ASCENT_FACTOR = 0.8;

/** descent 近似占 fontSize 比例（基线之下） */
export const DESCENT_FACTOR = 0.2;

/** 文本基线换算输入 */
type InputAlphabeticBaseline = {
  /** 文本锚点 y */
  y: number;
  /** 原始垂直锚点 */
  baseline: 'top' | 'middle' | 'bottom' | 'alphabetic';
  /** 行数 */
  lineCount: number;
  /** 行高 */
  lineHeight: number;
  /** 字号 */
  fontSize: number;
};

/** 判断 CSS font-family 栈是否包含等宽字体族关键字（兼容 `$font.mono` 字体栈） */
const isMonospaceFontFamily = (family: string | undefined): boolean => {
  if (family === undefined) return false;
  for (const part of family.split(',')) {
    const normalized = part
      .trim()
      .replace(/^["']|["']$/g, '')
      .toLowerCase();
    if (normalized === 'monospace' || normalized === 'ui-monospace') return true;
  }
  return false;
};

/** 无字体引擎时的单段前进量；普通 ASCII 不需要 Unicode 分段 */
const estimateFallbackWidth = (text: string, font: TextFont): number => {
  const monospace = isMonospaceFontFamily(font.family);
  const asciiAdvance = (code: number) => (monospace ? 600 : asciiAdvances[code - 32]);
  let units = 0;
  if (printableAscii.test(text)) {
    for (let i = 0; i < text.length; i++) units += asciiAdvance(text.charCodeAt(i));
  } else {
    const graphemes = getOrCreateGraphemeSegmenter();
    for (const { segment } of graphemes.segment(text.normalize('NFD'))) {
      if (nonPrinting.test(segment)) continue;
      const base = segment.charCodeAt(0);
      // ASCII 基字母可带组合重音；键帽 emoji 虽以 ASCII 开头，仍按一个全宽字素
      units += base >= 32 && base <= 126 && !segment.includes('\u20e3') ? asciiAdvance(base) : 1000;
    }
  }
  return (units / 1000) * font.size;
};

/** 把文本块垂直锚点折算成首行 alphabetic 基线 y */
export const calculateAlphabeticBaselineY = (input: InputAlphabeticBaseline): number => {
  const { y, baseline, lineCount, lineHeight, fontSize } = input;
  const ascent = fontSize * ASCENT_FACTOR;
  const descent = fontSize * DESCENT_FACTOR;
  const span = (lineCount - 1) * lineHeight;

  switch (baseline) {
    case 'top':
      return y + ascent;
    case 'bottom':
      return y - span - descent;
    case 'middle':
      return y - span / 2 + (ascent - descent) / 2;
    case 'alphabetic':
      return y;
  }
};

/**
 * 兜底文字度量
 * @description 按参考字宽与字素估算前进量和基线；不查询系统字体
 * @throws `font.size` 为负数或非有限数值时抛出 `RetikzCoreError`
 */
export const fallbackMeasurer: TextMeasurer = (text, font) => {
  if (!Number.isFinite(font.size) || font.size < 0) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Compile,
      `fallbackMeasurer: invalid font.size '${font.size}'; must be a non-negative finite number`,
    );
  }

  return {
    width: estimateFallbackWidth(text, font),
    height: font.size * 1.2,
    ascent: font.size * ASCENT_FACTOR,
    descent: font.size * DESCENT_FACTOR,
  };
};
