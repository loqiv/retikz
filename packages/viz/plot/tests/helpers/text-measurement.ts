import { DEFAULT_FONT_SIZE, fallbackMeasurer, measureTextBlock } from '@retikz/core';
import type { TextBlockMeasurer } from '@retikz/core';

/** 布局单元测试显式使用 Core 默认字体环境；宿主继承由编译集成测试覆盖 */
export const measureLabel: TextBlockMeasurer = input =>
  measureTextBlock(input, { measureText: fallbackMeasurer, rootFontSize: DEFAULT_FONT_SIZE });
