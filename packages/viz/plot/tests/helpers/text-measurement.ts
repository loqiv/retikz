import type { IRNode } from '@retikz/core';
import { DEFAULT_FONT_SIZE, fallbackMeasurer, measureTextBlock } from '@retikz/core';
import type { TextBlockMeasurer, TextBlockMetrics } from '@retikz/core';

import { buildGuideTextMeasurement } from '../../src/shared';

/** 布局单元测试显式使用 Core 默认字体环境；宿主继承由编译集成测试覆盖 */
export const measureLabel: TextBlockMeasurer = input =>
  measureTextBlock(input, { measureText: fallbackMeasurer, rootFontSize: DEFAULT_FONT_SIZE });

/** 仅测试使用的辅助函数：从下沉后的 `IRNode` 测量文本逻辑尺寸 */
export const measureNodeText = (node: IRNode, fallbackFontSize?: number): TextBlockMetrics | undefined => {
  if (node.text === undefined) return undefined;
  return measureLabel(
    buildGuideTextMeasurement(
      node.text,
      {
        font: node.style?.font,
        lineHeight: node.layout?.lineHeight,
        maxTextWidth: node.layout?.maxTextWidth,
        textWrap: node.layout?.textWrap,
        textOverflow: node.layout?.textOverflow,
      },
      fallbackFontSize,
    ),
  );
};
