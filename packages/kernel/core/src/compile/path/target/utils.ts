import { DEFAULT_EPSILON } from '@retikz/math';

import type { IRPosition, IRTarget } from '../../../schemas';
import { FoldStepVia } from '../../../schemas';
import type { PathTargetContext } from '../types';

/** 使用 toward 计算 resolving phase 绑定的 target 裁剪点 */
export const clipTarget = (target: IRTarget, toward: IRPosition, context: PathTargetContext): IRPosition | null =>
  context.targetView.clipTarget(target, toward, context.scopeChain);

/** 根据 fold step 的方向计算正交折角点 */
export const foldCornersOf = (
  previous: IRPosition,
  current: IRPosition,
  via: FoldStepVia,
  fraction = 0.5,
): Array<IRPosition> => {
  if (via === FoldStepVia.HorizontalThenVertical) return [[current[0], previous[1]]];
  if (via === FoldStepVia.VerticalThenHorizontal) return [[previous[0], current[1]]];
  if (via === FoldStepVia.HorizontalVerticalHorizontal) {
    const x = previous[0] + (current[0] - previous[0]) * fraction;
    return [
      [x, previous[1]],
      [x, current[1]],
    ];
  }

  const y = previous[1] + (current[1] - previous[1]) * fraction;

  return [
    [previous[0], y],
    [current[0], y],
  ];
};

/** 判断两个已解析坐标是否在默认几何容差内重合 */
export const isPointWithinTolerance = (a: IRPosition | null, b: IRPosition | null): boolean =>
  !!a && !!b && Math.abs(a[0] - b[0]) <= DEFAULT_EPSILON && Math.abs(a[1] - b[1]) <= DEFAULT_EPSILON;
