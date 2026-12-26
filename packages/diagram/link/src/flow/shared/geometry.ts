import { curve, DEFAULT_EPSILON } from '@retikz/math';
import type { BoundsRect, CurveSegment, NumericRange, Position } from '@retikz/math';

/** 曲线细分检测的空间分辨率（单位为用户单位） */
const CURVE_TOLERANCE = 0.25;

const MAX_DEPTH = 8;

/** 计算曲线段的精确轴对齐包围盒 */
export const getFlowCurveBounds = (segment: CurveSegment): BoundsRect => {
  const x = curve.projectedRange(segment, [1, 0]);
  const y = curve.projectedRange(segment, [0, 1]);
  return { x: x.min, y: y.min, width: x.max - x.min, height: y.max - y.min };
};

/** 判断两个矩形在包含相切与数值容差（`DEFAULT_EPSILON`）的前提下是否重叠 */
export const doFlowBoundsOverlap = (a: Readonly<BoundsRect>, b: Readonly<BoundsRect>): boolean =>
  a.x <= b.x + b.width + DEFAULT_EPSILON &&
  b.x <= a.x + a.width + DEFAULT_EPSILON &&
  a.y <= b.y + b.height + DEFAULT_EPSILON &&
  b.y <= a.y + a.height + DEFAULT_EPSILON;

/** 通过自适应二分细分查找曲线段与障碍矩形的递增接触参数区间，按需忽略触及起点 `0` 或终点 `1` 的区间 */
export const findFlowCurveObstacleIntervals = (
  segment: CurveSegment,
  obstacle: Readonly<BoundsRect>,
  exemptStart = false,
  exemptEnd = false,
): Array<NumericRange> => {
  const intervals: Array<[number, number]> = [];

  const visit = (part: CurveSegment, start: number, end: number, depth: number): void => {
    const bounds = getFlowCurveBounds(part);
    if (!doFlowBoundsOverlap(bounds, obstacle)) return;

    const contained =
      bounds.x >= obstacle.x &&
      bounds.y >= obstacle.y &&
      bounds.x + bounds.width <= obstacle.x + obstacle.width &&
      bounds.y + bounds.height <= obstacle.y + obstacle.height;
    if (contained || depth >= MAX_DEPTH || Math.max(bounds.width, bounds.height) <= CURVE_TOLERANCE) {
      const previous = intervals.at(-1);
      if (previous !== undefined && Math.abs(previous[1] - start) <= DEFAULT_EPSILON) previous[1] = end;
      else intervals.push([start, end]);

      return;
    }

    const middle = (start + end) / 2;
    visit(curve.slice(part, 0, 0.5), start, middle, depth + 1);
    visit(curve.slice(part, 0.5, 1), middle, end, depth + 1);
  };

  visit(segment, 0, 1, 0);

  return intervals.filter(([start, end]) => !(exemptStart && start === 0) && !(exemptEnd && end === 1));
};

/** 自动求解对称 `bend` 路由时的候选弯曲角度列表（单位为度），靠前角度在同分时优先选中 */
export const FLOW_BEND_ANGLES: ReadonlyArray<number> = [30, 45, 60];

/** 返回从根向下的两条包含路径中最深的公共作用域 */
export const findCommonFlowScope = (
  sourceScopes: ReadonlyArray<string>,
  targetScopes: ReadonlyArray<string>,
): string | undefined => {
  let result: string | undefined;
  const length = Math.min(sourceScopes.length, targetScopes.length);

  for (let index = 0; index < length; index += 1) {
    if (sourceScopes[index] !== targetScopes[index]) break;
    result = sourceScopes[index];
  }

  return result;
};

/** 只折叠相邻的同坐标点，保留路径回访和输入点的只读约束 */
export const collapseFlowPoints = <TPoint extends Readonly<Position>>(
  points: ReadonlyArray<TPoint>,
): ReadonlyArray<TPoint> =>
  points.filter(
    (point, index) => index === 0 || point[0] !== points[index - 1][0] || point[1] !== points[index - 1][1],
  );
