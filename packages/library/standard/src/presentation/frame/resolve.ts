import { resolveBoxSpacing } from '@retikz/core';
import type { BoundsInsets } from '@retikz/math';

import { FrameSchema } from './schema';
import type { IRFrame } from './schema';

const DEFAULT_LOCAL_NAMESPACE = FrameSchema.shape.localNamespace.parse(undefined);
const DEFAULT_BOUNDING_SHAPE = FrameSchema.shape.boundingShape.parse(undefined);
const DEFAULT_GAP = FrameSchema.shape.gap.parse(undefined);
const DEFAULT_HEADER_DIRECTION = FrameSchema.shape.headerDirection.parse(undefined);

const DEFAULT_PADDING = FrameSchema.shape.padding.parse(undefined);
// Frame 的部分内边距沿用默认上边距补齐其余各边
const DEFAULT_SIDE_PADDING = resolveBoxSpacing(DEFAULT_PADDING, 0).top;
const DEFAULT_BORDER = FrameSchema.shape.border.parse(undefined);

/** 补齐默认值并展开四边内边距后的规范化画框配置 */
export type CanonicalFrame = Omit<IRFrame, 'padding' | 'border'> &
  Required<Pick<IRFrame, 'localNamespace' | 'boundingShape' | 'gap' | 'headerDirection'>> & {
    /** 已展开为上、右、下、左四边数值的外框内边距 */
    padding: BoundsInsets;
    /** 已补齐默认描边样式的外框配置 */
    border: NonNullable<IRFrame['border']> & Required<Pick<NonNullable<IRFrame['border']>, 'style'>>;
  };

/**
 * 补齐画框的各项默认配置并将 `padding` 展开为四边盒模型间距
 * @param source 持久化的画框复合图元输入
 * @returns 边框样式、内边距、标题间距与排列方向均已确定的规范化画框配置
 */
export const resolveFrame = (source: IRFrame): CanonicalFrame => ({
  ...source,
  localNamespace: source.localNamespace ?? DEFAULT_LOCAL_NAMESPACE,
  boundingShape: source.boundingShape ?? DEFAULT_BOUNDING_SHAPE,
  padding: resolveBoxSpacing(source.padding ?? DEFAULT_PADDING, DEFAULT_SIDE_PADDING),
  gap: source.gap ?? DEFAULT_GAP,
  headerDirection: source.headerDirection ?? DEFAULT_HEADER_DIRECTION,
  border: {
    ...source.border,
    style: source.border?.style ?? { ...DEFAULT_BORDER.style },
    cornerRadius: source.border?.cornerRadius ?? DEFAULT_BORDER.cornerRadius,
  },
});
