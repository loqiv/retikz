import type { TextBlockMeasurer } from '@retikz/core';
import type { BoundsInsets, BoundsRect, Position } from '@retikz/math';
import { DEG_TO_RAD } from '@retikz/math';

import { RetikzPlotError } from '../../../../error';
import type { PolarAngularLabel, PolarAngularLabelLayout, PolarLayout, PolarLayoutContext } from '../../../../geometry';
import { assertNonNegativeMargins } from '../../../../geometry';
import { buildGuideTextMeasurement, DEFAULT_AXIS_LABEL_GAP, DEFAULT_AXIS_TICK_LENGTH } from '../../../../shared';

/** 极坐标方向分量视为轴向的误差阈值 */
const POLAR_AXIS_EPSILON = 1e-9;

/** 将方向分量归为负向、轴向或正向 */
const polarDirectionSign = (component: number): -1 | 0 | 1 => {
  if (Math.abs(component) <= POLAR_AXIS_EPSILON) return 0;
  return component < 0 ? -1 : 1;
};

/** 标签矩形沿给定径向单位向量的支撑距离 */
const polarLabelRadialSupport = (horizontal: number, vertical: number, width: number, height: number): number =>
  Math.abs(horizontal) * (width / 2) + Math.abs(vertical) * (height / 2);

/** 计算角向标签在极坐标环外侧（`direction = 1`）或环内侧（`direction = -1`）的屏幕中心位置与水平对齐方式 */
export const layoutPolarAngularLabel = (
  { center, outerRadius }: { center: Readonly<Position>; outerRadius: number },
  label: PolarAngularLabel,
  options: {
    fontSize: number;
    measure: TextBlockMeasurer;
    radialOffset?: number;
    direction?: 1 | -1;
  },
): PolarAngularLabelLayout => {
  const {
    fontSize,
    measure,
    radialOffset = DEFAULT_AXIS_TICK_LENGTH + DEFAULT_AXIS_LABEL_GAP,
    direction = 1,
  } = options;
  const radians = label.angle * DEG_TO_RAD;
  const horizontal = Math.cos(radians);
  const vertical = Math.sin(radians);
  const horizontalSign = polarDirectionSign(horizontal);
  const verticalSign = polarDirectionSign(vertical);
  const projectedHorizontal = horizontalSign === 0 ? 0 : horizontal;
  const projectedVertical = verticalSign === 0 ? 0 : vertical;
  const { width, height } = measure(buildGuideTextMeasurement(label.text, label.style ?? {}, fontSize));
  const support = polarLabelRadialSupport(projectedHorizontal, projectedVertical, width, height);
  const labelRadius = Math.max(0, outerRadius + direction * (radialOffset + support));
  const effectiveHorizontalSign = horizontalSign * direction;

  return {
    position: [center[0] + projectedHorizontal * labelRadius, center[1] + projectedVertical * labelRadius],
    align: effectiveHorizontalSign < 0 ? 'end' : effectiveHorizontalSign > 0 ? 'start' : 'middle',
    size: { width, height },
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
    const support = polarLabelRadialSupport(projectedHorizontal, projectedVertical, labelWidth, labelHeight);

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
