import { vector2 } from '@retikz/math';
import type { Vector2 } from '@retikz/math';

import { RetikzStandardError, RetikzStandardErrorCode } from '../_shared';

/** 几何约束的错误路径相对于当前流带 */
export const ribbonError = (path: Array<string | number>, message: string) =>
  new RetikzStandardError({
    code: RetikzStandardErrorCode.GeometryInvalid,
    message,
    details: { path, fieldPath: path },
  });

/** 数值方向均为屏幕坐标系顺时针度数 */
export const unitDirection = (direction: number | Vector2): Vector2 => {
  if (typeof direction === 'number') return vector2.fromAngleDegrees(direction);
  const [x, y] = direction;
  const maxAbs = Math.max(Math.abs(x), Math.abs(y));
  return vector2.normalize([x / maxAbs, y / maxAbs]);
};
