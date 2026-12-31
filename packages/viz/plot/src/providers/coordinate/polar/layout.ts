import type { BoundsInsets, BoundsRect, Position, Vector2 } from '@retikz/math';

import type { AxisTextLayout, AxisTickLabelPlacement, AxisTickLabelPlacementContext } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import {
  assertNonNegativeMargins,
  buildRotatedBox,
  calculateRotatedBoxCorners,
  calculateRotatedNormalSpan,
} from '../../../geometry';
import type { PolarLayout, PolarLayoutContext } from './types';

/** 极坐标方向分量视为轴向的误差阈值 */
const POLAR_AXIS_EPSILON = 1e-9;

/** 极坐标外侧角轴外半径收缩的最大收敛轮数 */
const MAX_POLAR_LAYOUT_PASSES = 3;

/** 将方向分量归为负向、轴向或正向 */
const polarDirectionSign = (component: number): -1 | 0 | 1 => {
  if (Math.abs(component) <= POLAR_AXIS_EPSILON) return 0;
  return component < 0 ? -1 : 1;
};

/** 使用已测量尺寸与旋转角按象限定位角轴标签，内侧标签最多移至圆心 */
export const layoutPolarAngularLabel = (
  center: Position,
  radius: number,
  direction: 1 | -1,
  { frame: { normal }, size, rotate, tickLength, tickLabelGap }: AxisTickLabelPlacementContext,
): AxisTickLabelPlacement => {
  const horizontalSign = polarDirectionSign(normal[0]);
  const horizontal = horizontalSign === 0 ? 0 : normal[0];
  const vertical = polarDirectionSign(normal[1]) === 0 ? 0 : normal[1];
  const support = calculateRotatedNormalSpan(size, rotate, [horizontal, vertical]) / 2;
  const labelRadius = Math.max(0, radius + direction * (tickLength + tickLabelGap + support));
  return {
    position: [center[0] + direction * horizontal * labelRadius, center[1] + direction * vertical * labelRadius],
    textAlign: horizontalSign < 0 ? 'end' : horizontalSign > 0 ? 'start' : 'middle',
  };
};

const unitRadialOf = (center: Position, point: Position): Vector2 | null => {
  const dx = point[0] - center[0];
  const dy = point[1] - center[1];
  const dist = Math.hypot(dx, dy);
  if (dist <= POLAR_AXIS_EPSILON) return null;
  const ux = dx / dist;
  const uy = dy / dist;
  return [Math.abs(ux) <= POLAR_AXIS_EPSILON ? 0 : ux, Math.abs(uy) <= POLAR_AXIS_EPSILON ? 0 : uy];
};

const pointRadialShrinkNeeded = (point: Position, radial: Readonly<Vector2>, bounds: BoundsRect): number => {
  const minX = bounds.x;
  const maxX = bounds.x + bounds.width;
  const minY = bounds.y;
  const maxY = bounds.y + bounds.height;
  const [px, py] = point;
  const [ux, uy] = radial;
  let shrink = 0;

  if (px > maxX + 1e-9) {
    shrink = Math.max(shrink, ux > POLAR_AXIS_EPSILON ? (px - maxX) / ux : Number.POSITIVE_INFINITY);
  }
  if (px < minX - 1e-9) {
    shrink = Math.max(shrink, ux < -POLAR_AXIS_EPSILON ? (minX - px) / -ux : Number.POSITIVE_INFINITY);
  }
  if (py > maxY + 1e-9) {
    shrink = Math.max(shrink, uy > POLAR_AXIS_EPSILON ? (py - maxY) / uy : Number.POSITIVE_INFINITY);
  }
  if (py < minY - 1e-9) {
    shrink = Math.max(shrink, uy < -POLAR_AXIS_EPSILON ? (minY - py) / -uy : Number.POSITIVE_INFINITY);
  }

  return shrink;
};

const textRadialShrinkNeeded = (item: AxisTextLayout, center: Position, bounds: BoundsRect): number => {
  const radial = unitRadialOf(center, item.position);
  const corners = calculateRotatedBoxCorners(buildRotatedBox(item.position, item.size, item.rotate ?? 0));
  let shrink = 0;
  for (const corner of corners) {
    const needed = pointRadialShrinkNeeded(corner, radial ?? [0, 0], bounds);
    if (needed > shrink) shrink = needed;
  }
  return shrink;
};

/** 根据整图尺寸、边距预留与外侧角轴实际避让后 4 角点 OBB 单调收敛圆心与外半径；留白非法或外半径非正时抛出错误 */
export const layoutPolarCoordinate = (context: PolarLayoutContext): PolarLayout => {
  const { width, height } = context.size;
  let plotArea: BoundsRect;
  if (context.bounds !== undefined) {
    plotArea = context.bounds;
  } else {
    const explicit: Partial<BoundsInsets> = context.margin ?? {};
    const layoutReserve = context.reserve ?? {};
    const margins: BoundsInsets = {
      top: Math.max(explicit.top ?? layoutReserve.top ?? 0, layoutReserve.top ?? 0),
      right: Math.max(explicit.right ?? layoutReserve.right ?? 0, layoutReserve.right ?? 0),
      bottom: Math.max(explicit.bottom ?? layoutReserve.bottom ?? 0, layoutReserve.bottom ?? 0),
      left: Math.max(explicit.left ?? layoutReserve.left ?? 0, layoutReserve.left ?? 0),
    };
    assertNonNegativeMargins(margins);
    plotArea = {
      x: margins.left,
      y: margins.top,
      width: width - margins.left - margins.right,
      height: height - margins.top - margins.bottom,
    };
  }

  const center: Position = [plotArea.x + plotArea.width / 2, plotArea.y + plotArea.height / 2];
  let outerRadius = Math.min(plotArea.width, plotArea.height) / 2;
  if (outerRadius <= 0) {
    throw new RetikzPlotError(
      `plot: polar label reserve / margins exceed the ${width}×${height} canvas, leaving no radius`,
    );
  }

  const axisRadiusScale = context.axisRadiusScale ?? 1;
  if (context.bounds !== undefined || context.assembleOuterAngularAxes === undefined || axisRadiusScale <= 0) {
    return { center, outerRadius, plotArea };
  }

  for (let pass = 0; pass < MAX_POLAR_LAYOUT_PASSES; pass += 1) {
    const layouts = context.assembleOuterAngularAxes(center, outerRadius * axisRadiusScale);
    let requiredAxisShrink = 0;

    for (const layout of layouts) {
      if (layout === null) continue;
      if (layout.tickLines !== undefined) {
        for (const [from, to] of layout.tickLines) {
          const radial = unitRadialOf(center, to) ?? unitRadialOf(center, from) ?? [0, 0];
          const needed = pointRadialShrinkNeeded(to, radial, plotArea);
          if (needed > requiredAxisShrink) requiredAxisShrink = needed;
        }
      }
      for (const label of layout.tickLabels) {
        const needed = textRadialShrinkNeeded(label, center, plotArea);
        if (needed > requiredAxisShrink) requiredAxisShrink = needed;
      }
    }

    if (requiredAxisShrink <= 1e-6) break;

    const nextOuterRadius = outerRadius - requiredAxisShrink / axisRadiusScale;
    if (!Number.isFinite(nextOuterRadius) || nextOuterRadius <= 0) {
      throw new RetikzPlotError(
        `plot: polar label reserve / margins exceed the ${width}×${height} canvas, leaving no radius`,
      );
    }

    outerRadius = nextOuterRadius;
  }

  return { center, outerRadius, plotArea };
};
