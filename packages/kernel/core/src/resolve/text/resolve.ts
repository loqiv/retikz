import type { TextInlineSegment, TextFont, TextContentLineStyle } from '../../contract';
import { BoundaryLabelSchema } from '../../schemas';
import { combineOpacity } from '../style';
import { DEFAULT_CANONICAL_THEME } from '../theme';
import { resolveFontFamilyToken } from '../theme-tokens';
import { resolveFont, resolveFontSize, resolveFontWeight, resolveTextLineHeight } from './font';
import { isMathSegment, parseInlineSegments } from './inline';
import type {
  TextSegmentColorSource,
  InlineSegmentColorSource,
  CanonicalTextLine,
  TextLineResolveContext,
  TextLineColorSource,
  CanonicalTextBlock,
  InputTextBlockResolution,
  TextBlockResolveContext,
} from './types';

const TEXT_TEX_PARSE_ERROR = 'TEXT_TEX_PARSE_ERROR';

/** 边界标签的静态默认值，模块初始化时从权威 Schema 读取一次 */
export const DEFAULT_BOUNDARY_LABEL = BoundaryLabelSchema.parse({ text: '' });

/** 提取行级显式字体字段并换算字号，不写入值为 `undefined` 的属性以免覆盖块字体 */
const resolveExplicitFont = (
  sourceFont: Exclude<TextLineColorSource, string>['font'],
  context: TextLineResolveContext,
): TextContentLineStyle['font'] => {
  if (sourceFont === undefined) return undefined;
  const font: NonNullable<TextContentLineStyle['font']> = {};
  if (sourceFont.family !== undefined) {
    font.family = resolveFontFamilyToken(sourceFont.family, context.fontTokens ?? DEFAULT_CANONICAL_THEME.tokens.font, [
      ...(context.fieldPath ?? []),
      'font',
      'family',
    ]);
  }
  if (sourceFont.style !== undefined) font.style = sourceFont.style;
  const weight = resolveFontWeight(sourceFont.weight);
  if (weight !== undefined) font.weight = weight;
  if (sourceFont.size !== undefined) {
    font.size = resolveFontSize(sourceFont.size, {
      rootFontSize: context.rootFontSize,
      inheritedFontSize: context.inheritedFont.size,
    });
  }
  return font;
};

/** 让文字或公式片段继承行级字体，并将字号换算为数值 */
const resolveSegment = (
  segment: InlineSegmentColorSource,
  inheritedFont: TextFont,
  context: TextLineResolveContext,
): TextInlineSegment => {
  if (isMathSegment(segment))
    return {
      ...segment,
      fontSize: resolveFontSize(segment.fontSize, {
        rootFontSize: context.rootFontSize,
        inheritedFontSize: inheritedFont.size,
      }),
    };

  const sourceFont = segment.font;
  const resolved: Omit<TextSegmentColorSource, 'font'> & { font: TextFont } = {
    ...segment,
    font: resolveFont(sourceFont, { ...context, inheritedFont }),
  };

  return resolved;
};

/** 解析单行文字与公式片段，补齐片段字体和行级外观，并保留纯文本内容与混排标记 */
const resolveTextLine = (source: TextLineColorSource, context: TextLineResolveContext): CanonicalTextLine => {
  const parsed =
    typeof source === 'string'
      ? parseInlineSegments(source, context.isInlineMathEnabled)
      : 'segments' in source
        ? { segments: source.segments, hasMath: source.segments.some(isMathSegment), hasUnbalancedDelimiter: false }
        : parseInlineSegments(source.text, context.isInlineMathEnabled);
  const styled = typeof source === 'object' ? source : undefined;
  if (parsed.hasUnbalancedDelimiter && context.warn !== undefined) {
    context.warn(TEXT_TEX_PARSE_ERROR, context.warningMessage ?? 'Unbalanced `$` in text.');
  }

  const segments: Array<TextInlineSegment> = [];
  let plainText = '';
  if (parsed.segments.length > 0) {
    const inheritedFont = resolveFont(styled?.font, context);
    for (const segment of parsed.segments) {
      const resolved = resolveSegment(segment, inheritedFont, context);
      if (styled !== undefined) {
        resolved.fill = segment.fill ?? styled.fill;
        resolved.opacity = combineOpacity(segment.opacity, styled.opacity);
      }
      segments.push(resolved);
      if (!isMathSegment(resolved)) plainText += resolved.text;
    }
  }

  return {
    segments,
    plainText,
    isMixed: parsed.hasMath || (typeof source === 'object' && 'segments' in source),
    ...(styled === undefined
      ? {}
      : {
          style: {
            fill: styled.fill,
            opacity: styled.opacity,
            font: resolveExplicitFont(styled.font, context),
          },
        }),
  };
};

/** 从已解析的块级字体生成独立行和片段 */
const resolveBlockWithFont = (
  source: InputTextBlockResolution,
  context: TextBlockResolveContext,
  inheritedFont: TextFont,
): CanonicalTextBlock => {
  const { text, font: sourceFont, textColor, textAlign, lineHeight, maxTextWidth } = source;
  const { scale = { x: 1, y: 1 } } = context;
  const fontScale = Math.min(scale.x, scale.y);
  const font = fontScale === 1 ? inheritedFont : { ...inheritedFont, size: inheritedFont.size * fontScale };
  // ⚡单行正文直接写入最终行数组，不为 map 构造单元素输入数组
  const resolveLine = (line: TextLineColorSource): CanonicalTextLine => {
    // 普通字符串直接构造单个片段，片段字体仍独立于块字体
    if (typeof line === 'string' && fontScale === 1 && (!context.isInlineMathEnabled || !line.includes('$'))) {
      return {
        segments: [
          {
            text: line,
            font: {
              // ⚡无字号覆盖时，块级验证过的继承字号可直接用于独立片段字体
              size:
                sourceFont?.size === undefined
                  ? inheritedFont.size
                  : resolveFontSize(undefined, {
                      rootFontSize: context.rootFontSize,
                      inheritedFontSize: inheritedFont.size,
                    }),
              family: inheritedFont.family,
              weight: inheritedFont.weight,
              style: inheritedFont.style,
            },
          },
        ],
        plainText: line,
        isMixed: false,
      };
    }
    const resolved = resolveTextLine(line, { ...context, inheritedFont });
    // ⚡单位字号缩放直接使用本次解析新建的行与片段，避免再次复制字体和片段
    if (fontScale === 1) return resolved;
    return {
      ...resolved,
      segments: resolved.segments.map(segment =>
        isMathSegment(segment)
          ? { ...segment, fontSize: segment.fontSize * fontScale }
          : { ...segment, font: { ...segment.font, size: segment.font.size * fontScale } },
      ),
      ...(resolved.style?.font?.size === undefined
        ? {}
        : {
            style: { ...resolved.style, font: { ...resolved.style.font, size: resolved.style.font.size * fontScale } },
          }),
    };
  };
  const lines = typeof text === 'string' ? [resolveLine(text)] : text.map(resolveLine);
  return {
    font,
    lines,
    color: textColor,
    textAlign: textAlign ?? 'middle',
    lineHeight:
      lineHeight === undefined
        ? resolveTextLineHeight(undefined, font.size, context.lineHeightFactor ?? context.fontTokens?.lineHeight)
        : lineHeight * scale.y,
    textWrap: source.textWrap ?? 'wrap',
    textOverflow: source.textOverflow,
    maxTextWidth: maxTextWidth === undefined ? undefined : maxTextWidth * scale.x,
  };
};

/** 创建同一上下文的批量文本解析器，块和片段仍拥有各自的字体对象 */
export const createTextBlockResolver = (context: TextBlockResolveContext) => {
  let defaultFont: TextFont | undefined;
  return (source: InputTextBlockResolution): CanonicalTextBlock => {
    // ⚡同批未覆盖字体的文本块只解析一次继承基底，显式字号仍逐块解析
    const inheritedFont =
      source.font === undefined
        ? { ...(defaultFont ??= resolveFont(undefined, context)) }
        : resolveFont(source.font, context);
    return resolveBlockWithFont(source, context, inheritedFont);
  };
};

/** 统一解析文本块的作者行，硬换行保留到共享布局阶段 */
export const resolveTextBlock = (
  source: InputTextBlockResolution,
  context: TextBlockResolveContext,
): CanonicalTextBlock => resolveBlockWithFont(source, context, resolveFont(source.font, context));
