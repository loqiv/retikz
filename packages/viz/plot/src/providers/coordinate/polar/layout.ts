import type { BoundsInsets, BoundsRect, Position } from '@retikz/math';
import { DEG_TO_RAD } from '@retikz/math';

import type { AxisTickLabelPlacement, AxisTickLabelPlacementContext } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { assertNonNegativeMargins, normalHalfExtentOf } from '../../../geometry';
import { buildGuideTextMeasurement, DEFAULT_AXIS_LABEL_GAP, DEFAULT_AXIS_TICK_LENGTH } from '../../../shared';
import type { PolarLayout, PolarLayoutContext } from './types';

/** 极坐标方向分量视为轴向的误差阈值 */
const POLAR_AXIS_EPSILON = 1e-9;

/** 将方向分量归为负向、轴向或正向 */
const polarDirectionSign = (component: number): -1 | 0 | 1 => {
  if (Math.abs(component) <= POLAR_AXIS_EPSILON) return 0;
  return component < 0 ? -1 : 1;
};

/** 使用已测量尺寸按象限定位角轴标签，内侧标签最多移至圆心 */
export const layoutPolarAngularLabel = (
  center: Position,
  radius: number,
  direction: 1 | -1,
  { frame: { normal }, size, tickLength, tickLabelGap }: AxisTickLabelPlacementContext,
): AxisTickLabelPlacement => {
  const horizontalSign = polarDirectionSign(normal[0]);
  const horizontal = horizontalSign === 0 ? 0 : normal[0];
  const vertical = polarDirectionSign(normal[1]) === 0 ? 0 : normal[1];
  const support = normalHalfExtentOf([horizontal, vertical], size.width, size.height);
  const labelRadius = Math.max(0, radius + direction * (tickLength + tickLabelGap + support));
  return {
    position: [center[0] + direction * horizontal * labelRadius, center[1] + direction * vertical * labelRadius],
    textAlign: horizontalSign < 0 ? 'end' : horizontalSign > 0 ? 'start' : 'middle',
  };
};

/** 根据整图尺寸、边距预留与可见角向标签包围盒计算极坐标圆心与最大可用外半径；留白非法或外半径非正时抛出错误 */
export const layoutPolarCoordinate = (context: PolarLayoutContext): PolarLayout => {
  const { width, height } = context.size;
  const fontSize = context.text.fontSize;
  const measure = context.text.measure;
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

  const availableWidth = plotArea.width;
  const availableHeight = plotArea.height;
  const center: Position = [plotArea.x + availableWidth / 2, plotArea.y + availableHeight / 2];
  const minX = plotArea.x;
  const maxX = plotArea.x + availableWidth;
  const minY = plotArea.y;
  const maxY = plotArea.y + availableHeight;
  const radialOffset = DEFAULT_AXIS_TICK_LENGTH + DEFAULT_AXIS_LABEL_GAP;
  let outerRadius = Math.min(availableWidth, availableHeight) / 2;

  for (const label of context.angularLabels) {
    if (!Number.isFinite(label.angle)) continue;

    const labelRadialOffset = label.radialOffset ?? radialOffset;
    const radians = label.angle * DEG_TO_RAD;
    const horizontal = Math.cos(radians);
    const vertical = Math.sin(radians);
    const horizontalSign = polarDirectionSign(horizontal);
    const verticalSign = polarDirectionSign(vertical);
    const projectedHorizontal = horizontalSign === 0 ? 0 : horizontal;
    const projectedVertical = verticalSign === 0 ? 0 : vertical;
    const { width: labelWidth, height: labelHeight } = measure(
      buildGuideTextMeasurement(label.text, label.style ?? {}, fontSize),
    );
    const support = normalHalfExtentOf([projectedHorizontal, projectedVertical], labelWidth, labelHeight);

    if (horizontalSign === 0) {
      if (center[0] - labelWidth / 2 < minX || center[0] + labelWidth / 2 > maxX) outerRadius = 0;
    } else {
      const horizontalLimit =
        horizontalSign > 0
          ? (maxX - center[0] - labelWidth / 2) / horizontal - labelRadialOffset - support
          : (center[0] - minX - labelWidth / 2) / -horizontal - labelRadialOffset - support;
      outerRadius = Math.min(outerRadius, horizontalLimit);
    }

    if (verticalSign === 0) {
      if (center[1] - labelHeight / 2 < minY || center[1] + labelHeight / 2 > maxY) outerRadius = 0;
    } else {
      const verticalLimit =
        verticalSign > 0
          ? (maxY - center[1] - labelHeight / 2) / vertical - labelRadialOffset - support
          : (center[1] - minY - labelHeight / 2) / -vertical - labelRadialOffset - support;
      outerRadius = Math.min(outerRadius, verticalLimit);
    }
  }

  if (outerRadius <= 0) {
    throw new RetikzPlotError(
      `plot: polar label reserve / margins exceed the ${width}×${height} canvas, leaving no radius`,
    );
  }

  return { center, outerRadius, plotArea };
};
