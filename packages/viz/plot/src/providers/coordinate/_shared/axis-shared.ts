import type { IRPathArrow, IRTextBlock, NodeTextAlign } from '@retikz/core';
import { resolvePathLabelPlacement } from '@retikz/core';
import type { IRDataScalarValue } from '@retikz/data';
import { RAD_TO_DEG } from '@retikz/math';
import type { Position, Vector2 } from '@retikz/math';

import type { CoordinateAxisLayout, PositionScale } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { AxisTickLabelOrientation, AxisTickMarkKind, AxisTitleAnchor, AxisTitleOrientation } from '../../../schemas';
import type { IRPlotAxisGuide, IRPlotGuideLineStyle, IRPlotGuideTextStyle } from '../../../schemas';
import { DEFAULT_AXIS_LABEL_GAP, DEFAULT_AXIS_TICK_LENGTH } from '../../../shared';

/** 一段直线（首尾两点） */
export type Segment = readonly [Position, Position];

/** 启用状态下的坐标轴主线配置 */
export type AxisLineToken = Exclude<NonNullable<IRPlotAxisGuide['line']>, false>;

/** 坐标轴刻度配置 */
export type AxisTicksToken = NonNullable<IRPlotAxisGuide['ticks']>;

/** 启用状态下的形状刻度标记配置 */
export type AxisShapeTickMarkToken = Exclude<Exclude<NonNullable<AxisTicksToken['mark']>, false>, { kind: 'line' }>;

type AxisTextStyle = IRPlotGuideTextStyle & { rotate?: number };

type AxisTitleToken = Exclude<NonNullable<IRPlotAxisGuide['title']>, string>;

type AxisTitlePlacementValue = NonNullable<AxisTitleToken['placement']>;

type AxisTitleTokenOrientation = NonNullable<AxisTitleToken['orientation']>;

type AxisTitleTokenAnchor = NonNullable<AxisTitleToken['anchor']>;

type AxisTitleShiftValue = NonNullable<AxisTitleToken['shift']>;

/** 解析后的坐标轴标题配置 */
export type AxisTitleConfig = {
  text: IRTextBlock;
  padding?: number;
  placement?: AxisTitlePlacementValue;
  orientation?: AxisTitleTokenOrientation;
  anchor?: AxisTitleTokenAnchor;
  shift?: AxisTitleShiftValue;
} & AxisTextStyle;

/** 对象形态的坐标轴网格配置 */
export type AxisGridConfig = Exclude<NonNullable<IRPlotAxisGuide['grid']>, boolean>;

/** 启用状态下的次网格配置 */
export type AxisMinorGridToken = Exclude<NonNullable<AxisGridConfig['minor']>, false>;

const textStyleProps = (style: AxisTextStyle | undefined): AxisTextStyle => ({
  ...(style?.font !== undefined ? { font: style.font } : {}),
  ...(style?.textColor !== undefined ? { textColor: style.textColor } : {}),
  ...(style?.opacity !== undefined ? { opacity: style.opacity } : {}),
  ...(style?.textAlign !== undefined ? { textAlign: style.textAlign } : {}),
  ...(style?.lineHeight !== undefined ? { lineHeight: style.lineHeight } : {}),
  ...(style?.textWrap !== undefined ? { textWrap: style.textWrap } : {}),
  ...(style?.textOverflow !== undefined ? { textOverflow: style.textOverflow } : {}),
  ...(style?.maxTextWidth !== undefined ? { maxTextWidth: style.maxTextWidth } : {}),
  ...(style?.rotate !== undefined ? { rotate: style.rotate } : {}),
});

/** 计算二维向量的屏幕角度（度，`0° = +x`，顺时针向 `+y`） */
export const vectorAngleDegrees = (vector: Readonly<Vector2>): number => Math.atan2(vector[1], vector[0]) * RAD_TO_DEG;

/** 若轴布局存在任一可绘内容则返回自身，否则收口为空轴 `null` */
export const finalizeAxisLayout = (layout: CoordinateAxisLayout): CoordinateAxisLayout | null => {
  const hasContent =
    layout.baseline !== undefined ||
    (layout.tickLines !== undefined && layout.tickLines.length > 0) ||
    (layout.tickShapes !== undefined && layout.tickShapes.length > 0) ||
    layout.tickLabels.length > 0 ||
    layout.title !== undefined;
  return hasContent ? layout : null;
};

/** 提取启用状态下的形状刻度标记配置；未启用时返回 `null` */
export const axisShapeTickMarkOf = (guide: IRPlotAxisGuide): AxisShapeTickMarkToken | null => {
  const mark = guide.ticks?.mark;
  return mark !== undefined && mark !== false && mark.kind === AxisTickMarkKind.Shape ? mark : null;
};

/** 判断坐标轴是否启用了非线段形状刻度标记 */
export const hasAxisTickShape = (guide: IRPlotAxisGuide): boolean => axisShapeTickMarkOf(guide) !== null;

/** 计算形状刻度标记的宽高与法向偏移 */
export const shapeTickMarkSizeOf = (
  mark: AxisShapeTickMarkToken,
): { width: number; height: number; offset: number } => {
  const size = mark.size ?? 4;
  const width = mark.width ?? size;
  const height = mark.height ?? size;

  return { width, height, offset: mark.offset ?? Math.max(width, height) / 2 };
};

const axisTitleAlignOf = (title: AxisTitleConfig, tangent: Readonly<Vector2>): NodeTextAlign | undefined => {
  const align = title.anchor;
  if (align === undefined || align === AxisTitleAnchor.Auto) return undefined;
  if (align === AxisTitleAnchor.Center) return 'middle';
  if (Math.abs(tangent[0]) < Math.abs(tangent[1])) return 'middle';

  const positiveDirectionGoesRight = tangent[0] >= 0;
  if (align === AxisTitleAnchor.Start) return positiveDirectionGoesRight ? 'start' : 'end';

  return positiveDirectionGoesRight ? 'end' : 'start';
};

/** 提取指南线段样式字段为 Core Path 样式值原子 */
export const guideLineStyleProps = (style: IRPlotGuideLineStyle | undefined): IRPlotGuideLineStyle => ({
  ...(style?.stroke !== undefined ? { stroke: style.stroke } : {}),
  ...(style?.strokeWidth !== undefined ? { strokeWidth: style.strokeWidth } : {}),
  ...(style?.opacity !== undefined ? { opacity: style.opacity } : {}),
  ...(style?.dashPattern !== undefined ? { dashPattern: style.dashPattern } : {}),
  ...(style?.dashOffset !== undefined ? { dashOffset: style.dashOffset } : {}),
  ...(style?.lineCap !== undefined ? { lineCap: style.lineCap } : {}),
  ...(style?.lineJoin !== undefined ? { lineJoin: style.lineJoin } : {}),
});

const axisTickLineMarkOf = (
  guide: IRPlotAxisGuide,
): { length: number; line: IRPlotGuideLineStyle | false } | false | null => {
  const mark = guide.ticks?.mark;
  if (mark === false) return false;
  if (mark === undefined) {
    return {
      length: guide.ticks?.length ?? DEFAULT_AXIS_TICK_LENGTH,
      line: guide.ticks?.line === false ? false : guideLineStyleProps(guide.ticks?.line),
    };
  }

  if (mark.kind !== AxisTickMarkKind.Line) return null;

  return {
    length: mark.length ?? DEFAULT_AXIS_TICK_LENGTH,
    line: mark.line === false ? false : guideLineStyleProps(mark.line),
  };
};

/** 读取坐标轴主线样式，关闭时返回 `false` */
export const axisLineStyleOf = (guide: IRPlotAxisGuide): IRPlotGuideLineStyle | false =>
  guide.line === false ? false : guideLineStyleProps(guide.line);

/** 读取启用状态下的坐标轴主线对象配置 */
export const axisLineTokenOf = (guide: IRPlotAxisGuide): AxisLineToken | undefined =>
  guide.line !== undefined && guide.line !== false ? guide.line : undefined;

/** 将显式启用的坐标轴端点转换为 Core 箭头值原子 */
export const axisLineArrowsOf = (guide: IRPlotAxisGuide): IRPathArrow | undefined => {
  const source = axisLineTokenOf(guide)?.arrow;
  if (source === undefined) return undefined;
  const arrow: IRPathArrow = {};
  if (source.negative !== undefined && source.negative !== false) {
    arrow.start = source.negative === true ? {} : source.negative;
  }
  if (source.positive !== undefined && source.positive !== false) {
    arrow.end = source.positive === true ? {} : source.positive;
  }
  return arrow;
};

/** 校验非笛卡尔坐标轴未使用仅限笛卡尔的端点箭头主线配置 */
export const assertNoCartesianOnlyAxisLineGeometry = (guide: IRPlotAxisGuide): void => {
  const line = axisLineTokenOf(guide);
  if (line === undefined) return;
  if (line.arrow !== undefined) {
    throw new RetikzPlotError('plot: axis line arrow is only supported for cartesian axes');
  }
};

/** 计算坐标轴刻度在法向占用的长度 */
export const calculateAxisTickLength = (guide: IRPlotAxisGuide): number => {
  const line = axisTickLineMarkOf(guide);
  if (line !== null) return line === false ? 0 : line.length;

  const shape = axisShapeTickMarkOf(guide);
  if (shape === null) return DEFAULT_AXIS_TICK_LENGTH;

  const size = shapeTickMarkSizeOf(shape);

  return size.offset + Math.max(size.width, size.height) / 2;
};

/** 读取线段刻度样式，非线段或关闭时返回 `false` */
export const axisTickLineStyleOf = (guide: IRPlotAxisGuide): IRPlotGuideLineStyle | false => {
  const line = axisTickLineMarkOf(guide);
  return line === null || line === false || line.line === false ? false : line.line;
};

/** 将轴标题位置关键字或数值折算为 `[0, 1]` 沿轴比例（复用 Core 路径标签位置语义） */
export const resolveAxisTitlePlacementRatio = (placement: AxisTitlePlacementValue | undefined): number =>
  resolvePathLabelPlacement({ position: placement }, false).position;

/** 解析轴标题配置对象，未配置标题时返回 `null` */
export const resolveAxisTitle = (guide: IRPlotAxisGuide): AxisTitleConfig | null => {
  if (guide.title === undefined) return null;
  if (typeof guide.title === 'string') return { text: guide.title };

  return {
    text: guide.title.text,
    padding: guide.title.padding,
    placement: guide.title.placement,
    orientation: guide.title.orientation,
    anchor: guide.title.anchor,
    shift: guide.title.shift,
    ...textStyleProps(guide.title),
  };
};

/** 按刻度标签显式方向策略与当前位置轴切向计算旋转角度（度） */
export const calculateAxisTickLabelOrientationAngle = (
  orientation: AxisTickLabelOrientation,
  axisTangent: Readonly<Vector2>,
): number => {
  switch (orientation) {
    case AxisTickLabelOrientation.Horizontal:
      return 0;
    case AxisTickLabelOrientation.Vertical:
      return -90;
    case AxisTickLabelOrientation.Axis:
      return vectorAngleDegrees(axisTangent);
  }
};

/** 计算轴标题最终旋转角度 */
export const resolveAxisTitleRotation = (
  title: AxisTitleConfig,
  fallback: number | undefined,
  axisTangent: Readonly<Vector2> | undefined,
): number | undefined => {
  if (title.rotate !== undefined) return title.rotate;
  switch (title.orientation) {
    case AxisTitleOrientation.Horizontal:
      return 0;
    case AxisTitleOrientation.Vertical:
      return -90;
    case AxisTitleOrientation.Axis:
      return axisTangent !== undefined ? vectorAngleDegrees(axisTangent) : fallback;
    default:
      return fallback;
  }
};

/** 按切向与法向偏移计算轴标题最终锚点坐标 */
export const calculateShiftedAxisTitlePosition = (
  position: Readonly<Position>,
  tangent: Readonly<Vector2>,
  normal: Readonly<Vector2>,
  shift: AxisTitleShiftValue | undefined,
): Position => {
  const along = shift?.along ?? 0;
  const outward = shift?.normal ?? 0;

  return [
    position[0] + tangent[0] * along + normal[0] * outward,
    position[1] + tangent[1] * along + normal[1] * outward,
  ];
};

/** 结合锚点方向与切向解析轴标题文字样式 */
export const resolveAxisTitleTextStyle = (title: AxisTitleConfig, tangent: Readonly<Vector2>): AxisTextStyle => {
  const anchorAlign = axisTitleAlignOf(title, tangent);
  return { ...textStyleProps(title), ...(anchorAlign !== undefined ? { textAlign: anchorAlign } : {}) };
};

/** 读取刻度标签文字样式，关闭标签时返回 `false` */
export const axisTickLabelStyleOf = (guide: IRPlotAxisGuide): AxisTextStyle | false =>
  guide.tickLabels === false ? false : textStyleProps(guide.tickLabels);

/** 读取刻度与刻度标签之间的间距 */
export const axisTickLabelGapOf = (guide: IRPlotAxisGuide): number =>
  guide.tickLabels !== false ? (guide.tickLabels?.gap ?? DEFAULT_AXIS_LABEL_GAP) : DEFAULT_AXIS_LABEL_GAP;

/** 读取对象形态的网格配置 */
export const axisGridTokenOf = (guide: IRPlotAxisGuide): AxisGridConfig | undefined =>
  typeof guide.grid === 'object' ? guide.grid : undefined;

/** 读取启用状态下的次网格配置 */
export const axisMinorGridTokenOf = (grid: AxisGridConfig | undefined): AxisMinorGridToken | undefined =>
  grid?.minor !== undefined && grid.minor !== false ? grid.minor : undefined;

/** 提取网格线样式 */
export const axisGridStyleOf = (
  grid: AxisGridConfig | AxisMinorGridToken | undefined,
): IRPlotGuideLineStyle | undefined => (grid === undefined ? undefined : guideLineStyleProps(grid));

/** 计算带状比例尺上按 `bandPosition` 偏移后的网格线坐标 */
export const calculateGridCoordinate = (
  scale: PositionScale,
  value: IRDataScalarValue,
  bandPosition: number | undefined,
): number => {
  const coordinate = scale.coordinate(value);
  if (!Number.isFinite(coordinate) || !Number.isFinite(scale.bandwidth) || scale.bandwidth <= 0) return coordinate;
  return coordinate + ((bandPosition ?? 0.5) - 0.5) * scale.bandwidth;
};

/** 在保留既有顺序的前提下，按最终投影位置追加缺失的映射 `scale.range()` 首尾边界 */
export const appendMissingScaleRangeBoundaries = (scale: PositionScale, coordinates: Array<number>): Array<number> => {
  const range = scale.range();
  const boundaries = range[0] === range[1] ? [range[0]] : [range[0], range[1]];
  const result = [...coordinates];

  boundaries.forEach(boundary => {
    if (!Number.isFinite(boundary)) return;
    if (result.some(existing => Math.abs(existing - boundary) <= 1e-6)) return;
    result.push(boundary);
  });

  return result;
};

/** 过滤与主网格重合的次网格投影位置（排序主网格后二分检索，保持次网格原有顺序） */
export const filterOverlappingGridCoordinates = (
  coordinates: Array<number>,
  referenceCoordinates: ReadonlyArray<number>,
): Array<number> => {
  const sortedReferences = referenceCoordinates.filter(value => Number.isFinite(value)).sort((a, b) => a - b);
  if (sortedReferences.length === 0) return coordinates;

  return coordinates.filter(projected => {
    if (!Number.isFinite(projected)) return true;
    let low = 0;
    let high = sortedReferences.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (sortedReferences[mid] < projected) low = mid + 1;
      else high = mid;
    }
    const overlapLeft = low > 0 && Math.abs(sortedReferences[low - 1] - projected) <= 1e-6;
    const overlapRight = low < sortedReferences.length && Math.abs(sortedReferences[low] - projected) <= 1e-6;
    return !overlapLeft && !overlapRight;
  });
};
