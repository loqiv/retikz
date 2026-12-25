import type { IRNode } from '@retikz/core';
import { pickDefined } from '@retikz/foundation';

import type { GuideTextVisualInput } from '../../shared';
import { resolveGuideFontWithFallback } from '../../shared';

const GUIDE_LAYOUT_KEYS = ['textAlign', 'lineHeight', 'maxTextWidth', 'textWrap', 'textOverflow'] as const;
const GUIDE_STYLE_KEYS = ['textColor', 'opacity'] as const;

/** 将轴或图例的文本外观配置组装为 Core Node 的样式、布局与旋转字段，未指定字号时回退到给定字号 */
export const buildGuideTextSourceProps = (
  value: GuideTextVisualInput,
  fontSize?: number,
): Pick<IRNode, 'style' | 'layout' | 'rotate'> => {
  const font = resolveGuideFontWithFallback(value.font, fontSize);
  return {
    style: {
      ...pickDefined(value, GUIDE_STYLE_KEYS),
      ...(font === undefined ? {} : { font }),
    },
    layout: pickDefined(value, GUIDE_LAYOUT_KEYS),
    ...pickDefined(value, ['rotate']),
  };
};
