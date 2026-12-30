import type { IRDataScalarValue } from '@retikz/data';
import { pickDefined } from '@retikz/foundation';
import type { Position, Vector2 } from '@retikz/math';
import { vector2 } from '@retikz/math';

import type { AxisTickShapePlacement, CoordinateAxisLayout, TickSet } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { RotatedBox } from '../../../geometry';
import { buildRotatedBox, calculateRotatedNormalSpan, sampleTicksByDensity } from '../../../geometry';
import {
  AxisTickDensityKind,
  AxisTickMarkKind,
  AxisTickShapeOrientation,
  AxisTitleAnchor,
  AxisTitleOrientation,
} from '../../../schemas';
import type {
  IRPlotAxisGuide,
  IRPlotAxisLine,
  IRPlotAxisTickShapeMark,
  IRPlotAxisTitle,
  IRPlotAxisTitleShift,
  IRPlotGuideLineStyle,
  IRPlotGuideTextStyle,
} from '../../../schemas';
import { DEFAULT_AXIS_LABEL_GAP, DEFAULT_AXIS_TICK_LENGTH } from '../../../shared';

/** 一段直线（首尾两点） */
export type Segment = readonly [Position, Position];

type AxisTextStyle = IRPlotGuideTextStyle & { rotate?: number };

const AXIS_TEXT_STYLE_KEYS = [
  'font',
  'textColor',
  'opacity',
  'textAlign',
  'lineHeight',
  'textWrap',
  'textOverflow',
  'maxTextWidth',
  'rotate',
] as const satisfies ReadonlyArray<keyof AxisTextStyle>;

const GUIDE_LINE_STYLE_KEYS = [
  'stroke',
  'strokeWidth',
  'opacity',
  'dashPattern',
  'dashOffset',
  'lineCap',
  'lineJoin',
] as const satisfies ReadonlyArray<keyof IRPlotGuideLineStyle>;

const textStyleProps = (style: AxisTextStyle | undefined): AxisTextStyle =>
  style === undefined ? {} : pickDefined(style, AXIS_TEXT_STYLE_KEYS);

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
export const axisShapeTickMarkOf = (guide: IRPlotAxisGuide): IRPlotAxisTickShapeMark | null => {
  const mark = guide.ticks !== undefined && 'mark' in guide.ticks ? guide.ticks.mark : undefined;
  return mark !== undefined && mark !== false && mark.kind === AxisTickMarkKind.Shape ? mark : null;
};

/** 判断坐标轴是否启用了非线段形状刻度标记 */
export const hasAxisTickShape = (guide: IRPlotAxisGuide): boolean => axisShapeTickMarkOf(guide) !== null;

/** 计算形状刻度标记的宽高与法向偏移 */
export const shapeTickMarkSizeOf = (
  mark: IRPlotAxisTickShapeMark,
): { width: number; height: number; offset: number } => {
  const size = mark.size ?? 4;
  const width = mark.width ?? size;
  const height = mark.height ?? size;

  return { width, height, offset: mark.offset ?? Math.max(width, height) / 2 };
};

/** 计算形状刻度标记的实际旋转角度（度），供溢出留白收敛与 Core 下沉共用 */
export const axisTickShapeRotationOf = (mark: IRPlotAxisTickShapeMark, placement: AxisTickShapePlacement): number => {
  let base: number;
  switch (mark.orientation) {
    case AxisTickShapeOrientation.Outward:
      base = vector2.toAngleDegrees(placement.normal);
      break;
    case AxisTickShapeOrientation.Inward:
      base = vector2.toAngleDegrees(placement.normal) + 180;
      break;
    case AxisTickShapeOrientation.Axis:
      base = vector2.toAngleDegrees(placement.tangent);
      break;
    default:
      base = 0;
  }
  return base + (mark.rotate ?? 0);
};

/** 构造单个形状刻度标记的精确二维旋转包围盒，供笛卡尔 2D/1D 视觉溢出计算共用 */
export const shapeTickMarkBoxOf = (mark: IRPlotAxisTickShapeMark, placement: AxisTickShapePlacement): RotatedBox => {
  const { width, height, offset } = shapeTickMarkSizeOf(mark);
  const position: Position = [
    placement.point[0] + placement.normal[0] * offset,
    placement.point[1] + placement.normal[1] * offset,
  ];
  return buildRotatedBox(position, { width, height }, axisTickShapeRotationOf(mark, placement));
};

/** 计算单个形状刻度标记沿刻度外法向的实际占用长度（与精确旋转包围盒一致） */
export const shapeTickMarkNormalExtentOf = (
  mark: IRPlotAxisTickShapeMark,
  placement: AxisTickShapePlacement,
): number => {
  const { width, height, offset } = shapeTickMarkSizeOf(mark);
  const rotate = axisTickShapeRotationOf(mark, placement);
  return Math.max(0, offset + calculateRotatedNormalSpan({ width, height }, rotate, placement.normal) / 2);
};

/** 按坐标轴 `ticks.density` 配置抽样可见刻度集（解析 Source IR 默认后委托纯数值抽样） */
export const sampleAxisVisibleTicks = (
  ticks: TickSet,
  source: Pick<NonNullable<IRPlotAxisGuide['ticks']>, 'density'> | undefined,
  coordinate: (value: IRDataScalarValue) => number,
): TickSet => {
  const density = source?.density;
  if (density === undefined || density.kind === AxisTickDensityKind.All || ticks.values.length <= 1) return ticks;
  return sampleTicksByDensity(
    ticks,
    {
      maxCount: density.maxCount,
      minGap: density.minGap,
      preserveEnds: density.preserveEnds ?? true,
    },
    coordinate,
  );
};

/** 提取引导线段样式字段为 Core Path 样式值原子 */
export const guideLineStyleProps = (style: IRPlotGuideLineStyle | undefined): IRPlotGuideLineStyle =>
  style === undefined ? {} : pickDefined(style, GUIDE_LINE_STYLE_KEYS);

const axisTickLineMarkOf = (
  guide: IRPlotAxisGuide,
): { length: number; line: IRPlotGuideLineStyle | false } | false | null => {
  if (guide.ticks === undefined) {
    return {
      length: DEFAULT_AXIS_TICK_LENGTH,
      line: {},
    };
  }
  if (!('mark' in guide.ticks)) {
    return {
      length: guide.ticks.length ?? DEFAULT_AXIS_TICK_LENGTH,
      line: guide.ticks.line === false ? false : guideLineStyleProps(guide.ticks.line),
    };
  }
  const { mark } = guide.ticks;
  if (mark === false) return false;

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
export const axisLineConfigOf = (guide: IRPlotAxisGuide): IRPlotAxisLine | undefined =>
  guide.line !== undefined && guide.line !== false ? guide.line : undefined;

/** 校验非笛卡尔坐标轴未使用仅限笛卡尔的端点箭头主线配置 */
export const assertNoCartesianOnlyAxisLineGeometry = (guide: IRPlotAxisGuide): void => {
  const line = axisLineConfigOf(guide);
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

/** 提取轴标题配置对象，未配置标题时返回 `null` */
export const axisTitleOf = (guide: IRPlotAxisGuide): IRPlotAxisTitle | null => {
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

/** 计算轴标题最终旋转角度 */
export const axisTitleRotationOf = (
  title: IRPlotAxisTitle,
  fallback: number | undefined,
  tangent: Readonly<Vector2> | undefined,
): number | undefined => {
  if (title.rotate !== undefined) return title.rotate;
  switch (title.orientation) {
    case AxisTitleOrientation.Horizontal:
      return 0;
    case AxisTitleOrientation.Vertical:
      return -90;
    case AxisTitleOrientation.Axis:
      return tangent !== undefined ? vector2.toAngleDegrees(tangent) : fallback;
    default:
      return fallback;
  }
};

/** 结合锚点方向与切向计算轴标题文字样式 */
export const axisTitleTextStyleOf = (title: IRPlotAxisTitle, tangent: Readonly<Vector2>): AxisTextStyle => {
  const base = textStyleProps(title);
  const anchor = title.anchor;
  if (anchor === undefined || anchor === AxisTitleAnchor.Auto) return base;
  if (anchor === AxisTitleAnchor.Center || Math.abs(tangent[0]) < Math.abs(tangent[1])) {
    return { ...base, textAlign: 'middle' };
  }
  const textAlign = (anchor === AxisTitleAnchor.Start) === tangent[0] >= 0 ? 'start' : 'end';
  return { ...base, textAlign };
};

/** 按切向与法向偏移计算轴标题最终锚点坐标 */
export const calculateShiftedAxisTitlePosition = (
  position: Position,
  tangent: Readonly<Vector2>,
  normal: Readonly<Vector2>,
  shift: IRPlotAxisTitleShift | undefined,
): Position => {
  if (shift === undefined) return position;
  const tangentOffset = shift.tangent ?? 0;
  const normalOffset = shift.normal ?? 0;

  return [
    position[0] + tangent[0] * tangentOffset + normal[0] * normalOffset,
    position[1] + tangent[1] * tangentOffset + normal[1] * normalOffset,
  ];
};

/** 读取刻度标签文字样式，关闭标签时返回 `false` */
export const axisTickLabelStyleOf = (guide: IRPlotAxisGuide): AxisTextStyle | false =>
  guide.tickLabels === false ? false : textStyleProps(guide.tickLabels);

/** 读取刻度与刻度标签之间的间距 */
export const axisTickLabelGapOf = (guide: IRPlotAxisGuide): number =>
  guide.tickLabels !== false ? (guide.tickLabels?.gap ?? DEFAULT_AXIS_LABEL_GAP) : DEFAULT_AXIS_LABEL_GAP;
