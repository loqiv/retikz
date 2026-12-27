import { DEFAULT_EPSILON } from '../constants';
import type { InputArcBoundingCandidates, Position } from '../primitives';
import { isAngleWithinArcSweep, RAD_TO_DEG } from '../primitives';

/** 射线与圆弧求交的输入参数 */
export type InputRayArcIntersection = InputArcBoundingCandidates & {
  /** 射线起点 */
  origin: Position;
  /** 射线方向向量，不要求单位化 */
  direction: Position;
  /**
   * 正向参数过滤容差
   * @default DEFAULT_EPSILON
   */
  tolerance?: number;
};

/** 计算射线与圆弧的所有正向交点参数（保留 `s > tolerance` 且落入扫描区间的解，退化或无交点返回空数组） */
export const intersectRayWithArc = ({
  origin,
  direction,
  center,
  radius,
  startAngleDeg,
  endAngleDeg,
  tolerance = DEFAULT_EPSILON,
}: InputRayArcIntersection): Array<number> => {
  if (radius <= 0) return [];

  const ox = origin[0] - center[0];
  const oy = origin[1] - center[1];
  const directionX = direction[0];
  const directionY = direction[1];
  const a = directionX * directionX + directionY * directionY;
  if (a <= tolerance * tolerance) return [];

  const b = 2 * (ox * directionX + oy * directionY);
  const c = ox * ox + oy * oy - radius * radius;
  const discriminant = b * b - 4 * a * c;
  const discriminantTolerance = DEFAULT_EPSILON * Math.max(1, b * b, Math.abs(4 * a * c));
  if (discriminant < -discriminantTolerance) return [];

  const discriminantRoot = discriminant > 0 ? Math.sqrt(discriminant) : 0;
  const t1 = (-b - discriminantRoot) / (2 * a);
  const t2 = (-b + discriminantRoot) / (2 * a);
  const intersections: Array<number> = [];

  for (const rayParameter of t1 === t2 ? [t1] : [t1, t2]) {
    if (rayParameter <= tolerance) continue;

    const pointX = ox + rayParameter * directionX;
    const pointY = oy + rayParameter * directionY;
    const angle = Math.atan2(pointY, pointX) * RAD_TO_DEG;
    if (isAngleWithinArcSweep({ startAngleDeg, endAngleDeg, angleDeg: angle })) {
      intersections.push(rayParameter);
    }
  }

  return intersections;
};
