import type { BoundsInsets } from '@retikz/math';

import type { TickSet } from '../../contract';
import { RetikzPlotError } from '../../error';

/** 合并 composition/decorations 与 guide 反馈的额外留白 */
export const addMarginReserve = (
  base: Partial<BoundsInsets> | undefined,
  extra: Partial<BoundsInsets> | undefined,
): BoundsInsets => ({
  top: (base?.top ?? 0) + (extra?.top ?? 0),
  right: (base?.right ?? 0) + (extra?.right ?? 0),
  bottom: (base?.bottom ?? 0) + (extra?.bottom ?? 0),
  left: (base?.left ?? 0) + (extra?.left ?? 0),
});

/** 校验四边边距均为非负有限数；任一边非法时抛出 RetikzPlotError */
export const assertNonNegativeMargins = (margins: BoundsInsets): void => {
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const value = margins[side];
    if (!Number.isFinite(value) || value < 0) {
      throw new RetikzPlotError(`plot: margin.${side} must be a non-negative finite number, got ${value}`);
    }
  }
};

/** 空刻度集：某维度无 axis 时给坐标轴下沉上下文的占位 */
export const createEmptyTicks = (): TickSet => ({ values: [], labels: [] });
