import { DEFAULT_EPSILON, vector2 } from '@retikz/math';
import type { Vector2 } from '@retikz/math';

import type { RibbonAlignment, RibbonCrossSection, RibbonWidthInterpolation } from '../constants';
import { ribbonError } from '../shared';
import type { CanonicalRibbon } from '../types';
import { intervalAt } from './interval';
import type { RibbonSpine } from './spine';
import { leftNormal } from './spine';

/** 使用绝对弧长定位的带宽约束 */
type WidthKnot = { distance: number; width: number };

/** 截面求值与侧边拟合共用的带宽模型 */
export type RibbonWidthModel = {
  knots: Array<WidthKnot>;
  interpolation: RibbonWidthInterpolation;
  align: RibbonAlignment;
  crossSection: RibbonCrossSection;
  /** 首尾无向截口轴之间的最短旋转角（弧度），平行截口时恒为 0 */
  sectionSweep: number;
};

/** 截口轴无向，同向与反向平行均使用固定轴 */
export const parallelSections = ({ startAxis, endAxis }: RibbonSpine) =>
  Math.abs(vector2.cross(startAxis, endAxis)) < DEFAULT_EPSILON;

const computeSectionSweep = (spine: RibbonSpine): number => {
  if (parallelSections(spine)) return 0;
  const { startAxis, endAxis } = spine;
  const cross = vector2.cross(startAxis, endAxis);
  const dot = vector2.dot(startAxis, endAxis);
  // 容忍三角函数在 90° 处产生的极小负零点积（如 cos(90°) = -6.12e-17），避免错误翻转到 -90°
  const flipped = dot < -DEFAULT_EPSILON;
  return Math.atan2(flipped ? -cross : cross, flipped ? -dot : Math.max(0, dot));
};

/** 只给显式宽度和首尾端点建结点。相同弧长比例的停靠点覆盖关键点宽度 */
export const buildWidths = (ribbon: CanonicalRibbon, spine: RibbonSpine): RibbonWidthModel => {
  const sectionSweep = ribbon.crossSection === 'section' ? computeSectionSweep(spine) : 0;
  if (ribbon.points.length === 2 && !ribbon.widthStops?.length) {
    return {
      knots: [
        { distance: 0, width: ribbon.points[0].width! },
        { distance: spine.length, width: ribbon.points[1].width! },
      ],
      interpolation: ribbon.widthInterpolation,
      align: ribbon.align,
      crossSection: ribbon.crossSection,
      sectionSweep,
    };
  }
  const constraints = new Map<number, WidthKnot>();
  for (const [index, knot] of ribbon.points.entries()) {
    if (knot.width === undefined) continue;
    const distance = index === 0 ? 0 : spine.segments[index - 1].end;
    constraints.set(distance / spine.length, { distance, width: knot.width });
  }
  for (const { offset, width } of ribbon.widthStops ?? []) {
    const distance = constraints.get(offset)?.distance ?? offset * spine.length;
    constraints.set(offset, { distance, width });
  }
  const knots = Array.from(constraints.values()).sort((a, b) => a.distance - b.distance);
  // 常宽区间中间的冗余约束不应打断解析三次侧边
  const effective =
    knots.length <= 2
      ? knots
      : knots.filter(
          (knot, index) =>
            index === 0 ||
            index === knots.length - 1 ||
            knot.width !== knots[index - 1].width ||
            knot.width !== knots[index + 1].width,
        );
  return {
    knots: effective,
    interpolation: ribbon.widthInterpolation,
    align: ribbon.align,
    crossSection: ribbon.crossSection,
    sectionSweep,
  };
};

/** 选择宽度插值区间，阶跃在结点处立即采用新值 */
export const widthInterval = ({ knots }: RibbonWidthModel, distance: number): number =>
  intervalAt(knots, distance, knot => knot.distance, knots.length - 2);

/** 拟合时指定单侧区间，避免在阶跃断点上跨区间平滑 */
export const widthAt = (model: RibbonWidthModel, distance: number, interval?: number): number => {
  const index = interval ?? widthInterval(model, distance);
  const a = model.knots[index];
  const b = model.knots[index + 1];
  if (interval === undefined && distance === b.distance) return b.width;
  if (a.width === b.width || model.interpolation === 'step') return a.width;
  const t = (distance - a.distance) / (b.distance - a.distance);
  return a.width + (b.width - a.width) * (model.interpolation === 'smooth' ? t * t * (3 - 2 * t) : t);
};

/** 侧边 Hermite 控制柄需要对应插值区间内的单侧宽度导数 */
export const widthSlope = ({ knots, interpolation }: RibbonWidthModel, distance: number, interval: number): number => {
  const a = knots[interval];
  const b = knots[interval + 1];
  if (a.width === b.width || interpolation === 'step') return 0;
  const span = b.distance - a.distance;
  const rate = (b.width - a.width) / span;
  const t = (distance - a.distance) / span;
  return interpolation === 'smooth' ? 6 * t * (1 - t) * rate : rate;
};

/** 对宽度及其导数采用相同的左右分配比例 */
export const splitWidth = (model: RibbonWidthModel, width: number) => {
  switch (model.align) {
    case 'left':
      return { left: width, right: 0 };
    case 'right':
      return { left: 0, right: width };
    case 'center':
      return { left: width / 2, right: width / 2 };
  }
};

/** 两条无向截口轴间沿短角插值，相同轴始终沿用原单位向量 */
export const sectionAxis = (
  spine: RibbonSpine,
  widths: RibbonWidthModel,
  distance: number,
  tangent: Vector2,
): Vector2 => {
  if (widths.crossSection === 'normal') return leftNormal(tangent);
  const { startAxis, length } = spine;
  let axis = startAxis;
  if (widths.sectionSweep !== 0) {
    const angle = widths.sectionSweep * (distance / length);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    axis = [cos * startAxis[0] - sin * startAxis[1], cos * startAxis[1] + sin * startAxis[0]];
  }
  if (vector2.cross(axis, tangent) <= DEFAULT_EPSILON) {
    throw ribbonError(
      ['crossSection'],
      'The interpolated cut axis must stay transverse to the spine without reversing sides.',
    );
  }
  return axis;
};
