import type { InputTextBlockMeasurement, IRNode, IRTextBlock, LabelVisualStyleSchema } from '@retikz/core';
import type { infer as ZodInfer } from 'zod';

type GuideTextVisualInput = ZodInfer<typeof LabelVisualStyleSchema> & Pick<IRNode, 'rotate'>;

/** 将轴或图例的文本外观配置投影为 Core 无槽位文本块测量输入，未指定字号时回退到给定字号 */
export const guideTextMeasurementOf = (
  text: IRTextBlock,
  value: GuideTextVisualInput,
  fontSize?: number,
): InputTextBlockMeasurement => {
  const { font, lineHeight, maxTextWidth, textWrap, textOverflow } = value;
  const resolvedFont = fontSize === undefined ? font : { ...font, size: font?.size ?? fontSize };
  return {
    text,
    ...(resolvedFont === undefined ? {} : { font: resolvedFont }),
    ...(lineHeight === undefined ? {} : { lineHeight }),
    ...(maxTextWidth === undefined ? {} : { maxTextWidth }),
    ...(textWrap === undefined ? {} : { textWrap }),
    ...(textOverflow === undefined ? {} : { textOverflow }),
  };
};

/** 从已构造的节点提取 Core 无槽位文本块测量输入；无正文时返回 `undefined`，未指定字号时按给定回退字号补齐 */
export const nodeTextMeasurementOf = (
  node: IRNode,
  fallbackFontSize?: number,
): InputTextBlockMeasurement | undefined => {
  if (node.text === undefined) return undefined;
  const font = node.style?.font;
  const resolvedFont = fallbackFontSize === undefined ? font : { ...font, size: font?.size ?? fallbackFontSize };
  const layout = node.layout;
  return {
    text: node.text,
    ...(resolvedFont === undefined ? {} : { font: resolvedFont }),
    ...(layout?.lineHeight === undefined ? {} : { lineHeight: layout.lineHeight }),
    ...(layout?.maxTextWidth === undefined ? {} : { maxTextWidth: layout.maxTextWidth }),
    ...(layout?.textWrap === undefined ? {} : { textWrap: layout.textWrap }),
    ...(layout?.textOverflow === undefined ? {} : { textOverflow: layout.textOverflow }),
  };
};

/** 将轴或图例的文本外观配置转换为 Core Node 的样式、布局与旋转字段，未指定字号时回退到给定字号 */
export const guideTextSourceProps = (
  value: GuideTextVisualInput,
  fontSize?: number,
): Pick<IRNode, 'style' | 'layout' | 'rotate'> => {
  const { rotate, textAlign, lineHeight, textWrap, textOverflow, maxTextWidth, ...style } = value;
  return {
    style: { ...style, font: { ...style.font, size: style.font?.size ?? fontSize } },
    layout: {
      ...(textAlign === undefined ? {} : { textAlign }),
      ...(textWrap === undefined ? {} : { textWrap }),
      ...(textOverflow === undefined ? {} : { textOverflow }),
      ...(lineHeight === undefined ? {} : { lineHeight }),
      ...(maxTextWidth === undefined ? {} : { maxTextWidth }),
    },
    ...(rotate === undefined ? {} : { rotate }),
  };
};
