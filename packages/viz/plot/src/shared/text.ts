import type { InputTextBlockMeasurement, IRFont, IRNode, IRTextBlock, LabelVisualStyleSchema } from '@retikz/core';
import { pickDefined } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';

type GuideTextVisualInput = ZodInfer<typeof LabelVisualStyleSchema> & Pick<IRNode, 'rotate'>;

const TEXT_MEASUREMENT_KEYS = ['lineHeight', 'maxTextWidth', 'textWrap', 'textOverflow'] as const;
const GUIDE_LAYOUT_KEYS = ['textAlign', ...TEXT_MEASUREMENT_KEYS] as const;
const GUIDE_STYLE_KEYS = ['textColor', 'opacity'] as const;

const resolveFontWithFallback = (font: IRFont | undefined, fallbackFontSize?: number): IRFont | undefined =>
  fallbackFontSize === undefined ? font : { ...font, size: font?.size ?? fallbackFontSize };

/** 判断文本块是否包含非空文本或 TeX 片段 */
export const hasTextBlockContent = (value: IRTextBlock): boolean => {
  if (typeof value === 'string') return value.length > 0;
  return value.some(line => {
    if (typeof line === 'string') return line.length > 0;
    if ('text' in line) return line.text.length > 0;
    return line.segments.some(segment => ('text' in segment ? segment.text : segment.tex).length > 0);
  });
};

/** 将轴或图例的文本外观配置组装为 Core 无槽位文本块测量输入，未指定字号时回退到给定字号 */
export const buildGuideTextMeasurement = (
  text: IRTextBlock,
  value: GuideTextVisualInput,
  fontSize?: number,
): InputTextBlockMeasurement => {
  const font = resolveFontWithFallback(value.font, fontSize);
  return {
    text,
    ...(font === undefined ? {} : { font }),
    ...pickDefined(value, TEXT_MEASUREMENT_KEYS),
  };
};

/** 从已构造的节点组装 Core 无槽位文本块测量输入；无正文时返回 `undefined`，未指定字号时按给定回退字号补齐 */
export const buildNodeTextMeasurement = (
  node: IRNode,
  fallbackFontSize?: number,
): InputTextBlockMeasurement | undefined => {
  if (node.text === undefined) return undefined;
  const font = resolveFontWithFallback(node.style?.font, fallbackFontSize);
  return {
    text: node.text,
    ...(font === undefined ? {} : { font }),
    ...(node.layout === undefined ? {} : pickDefined(node.layout, TEXT_MEASUREMENT_KEYS)),
  };
};

/** 将轴或图例的文本外观配置组装为 Core Node 的样式、布局与旋转字段，未指定字号时回退到给定字号 */
export const buildGuideTextSourceProps = (
  value: GuideTextVisualInput,
  fontSize?: number,
): Pick<IRNode, 'style' | 'layout' | 'rotate'> => {
  const font = resolveFontWithFallback(value.font, fontSize);
  return {
    style: {
      ...pickDefined(value, GUIDE_STYLE_KEYS),
      ...(font === undefined ? {} : { font }),
    },
    layout: pickDefined(value, GUIDE_LAYOUT_KEYS),
    ...pickDefined(value, ['rotate']),
  };
};
