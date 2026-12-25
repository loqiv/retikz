import type { InputTextBlockMeasurement, IRFont, IRTextBlock, LabelVisualStyleSchema } from '@retikz/core';
import { pickDefined } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';

const TEXT_MEASUREMENT_KEYS = ['lineHeight', 'maxTextWidth', 'textWrap', 'textOverflow'] as const;

/** 轴或图例文本外观输入（仅依赖 Core 值原子与旋转角，不耦合 `IRNode`） */
export type InputGuideTextVisual = ZodInfer<typeof LabelVisualStyleSchema> & { rotate?: number };

/** 为辅助文本字体补齐缺省字号 */
export const resolveGuideFontWithFallback = (font: IRFont | undefined, fallbackFontSize?: number): IRFont | undefined =>
  fallbackFontSize === undefined ? font : { ...font, size: font?.size ?? fallbackFontSize };

/** 将轴或图例的文本外观配置组装为 Core 无槽位文本块测量输入，未指定字号时回退到给定字号 */
export const buildGuideTextMeasurement = (
  text: IRTextBlock,
  value: InputGuideTextVisual,
  fontSize?: number,
): InputTextBlockMeasurement => {
  const font = resolveGuideFontWithFallback(value.font, fontSize);
  return {
    text,
    ...(font === undefined ? {} : { font }),
    ...pickDefined(value, TEXT_MEASUREMENT_KEYS),
  };
};
