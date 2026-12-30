import type { IRPathArrow, Side } from '@retikz/core';
import { pathLabelPositionRatioOf } from '@retikz/core';
import type { IRDataScalarValue } from '@retikz/data';
import { vector2 } from '@retikz/math';
import type { Position, Vector2 } from '@retikz/math';

import type {
  AxisBaselineLayout,
  AxisTextLayout,
  AxisTickShapePlacement,
  CoordinateAxisLayout,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { calculateRightHandNormal, calculateRotatedBoxSize, calculateUnitDirection } from '../../../geometry';
import type { IRPlotAxisCrossing, IRPlotAxisGuide, IRPlotAxisLine, IRPlotAxisTickEndpoint } from '../../../schemas';
import {
  AxisCrossingCorner,
  AxisCrossingLabelPolicy,
  AxisCrossingTickPolicy,
  AxisPlacementKind,
  AxisTickEndpointAffect,
} from '../../../schemas';
import { DEFAULT_AXIS_LABEL_GAP, buildGuideTextMeasurement } from '../../../shared';
import type { Segment, TickLabelLayoutOptions } from '../_shared';
import {
  axisLineConfigOf,
  axisLineStyleOf,
  axisTickLabelGapOf,
  axisTickLabelStyleOf,
  axisTickLineStyleOf,
  axisTitleOf,
  axisTitleRotationOf,
  axisTitleTextStyleOf,
  calculateAxisTickLength,
  calculateShiftedAxisTitlePosition,
  finalizeAxisLayout,
  fixedAxisTickLabelRotationOf,
  hasAxisTickShape,
  layoutTickLabels,
} from '../_shared';
import type { Cartesian1DCoordinateFrame, Cartesian1DGuideContext, CartesianGuideContext } from './types';

const CROSSING_CORNER_VECTOR = {
  [AxisCrossingCorner.TopLeft]: [-1, -1],
  [AxisCrossingCorner.TopRight]: [1, -1],
  [AxisCrossingCorner.BottomRight]: [1, 1],
  [AxisCrossingCorner.BottomLeft]: [-1, 1],
} as const satisfies Record<AxisCrossingCorner, Readonly<Vector2>>;

type CartesianTickEntry = {
  value: IRDataScalarValue;
  label: string;
  projected: number;
};

type StraightAxisGeometry = Readonly<{
  axisRange: readonly [number, number];
  lineTangent: Readonly<Vector2>;
  uprightTangent: Readonly<Vector2>;
  tickShapeTangent: Readonly<Vector2>;
  normal: Readonly<Vector2>;
  origin: Readonly<Position>;
  pointAt: (scalar: number) => Position;
}>;

type StraightAxisLayoutOptions = Readonly<{
  allowCrossing: boolean;
  preRotateLabelSupport: boolean;
  titleFallbackRotation: number | undefined;
  tickLabelLayoutOptions: TickLabelLayoutOptions;
}>;

const axisCrossingConfigOf = (guide: IRPlotAxisGuide): IRPlotAxisCrossing | undefined =>
  guide.crossing !== undefined && guide.crossing !== false ? guide.crossing : undefined;

const axisCrossingCornerOf = (guide: IRPlotAxisGuide): AxisCrossingCorner | undefined => {
  const crossing = axisCrossingConfigOf(guide);
  return crossing !== undefined && crossing.label === AxisCrossingLabelPolicy.Corner ? crossing.corner : undefined;
};

const isCrossingTickValue = (guide: IRPlotAxisGuide, value: IRDataScalarValue): boolean => {
  const crossing = axisCrossingConfigOf(guide);
  if (crossing === undefined) return false;
  const crossingValue = crossing.value ?? 0;
  return typeof crossingValue === 'number' && typeof value === 'number'
    ? Math.abs(crossingValue - value) <= 1e-6
    : String(crossingValue) === String(value);
};

const shouldHideCrossingTickLabel = (guide: IRPlotAxisGuide, value: IRDataScalarValue): boolean =>
  axisCrossingConfigOf(guide)?.label === AxisCrossingLabelPolicy.Hide && isCrossingTickValue(guide, value);

const shouldUseCrossingCornerLabel = (guide: IRPlotAxisGuide, value: IRDataScalarValue): boolean =>
  axisCrossingConfigOf(guide)?.label === AxisCrossingLabelPolicy.Corner && isCrossingTickValue(guide, value);

const axisTickEndpointPolicyOf = (guide: IRPlotAxisGuide): IRPlotAxisTickEndpoint | undefined => {
  const endpoint = guide.ticks?.endpoint;
  return endpoint !== undefined && endpoint !== false ? endpoint : undefined;
};

const axisLineArrowsOf = (guide: IRPlotAxisGuide): IRPathArrow | undefined => {
  const source = axisLineConfigOf(guide)?.arrow;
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

const hasAxisArrowEnd = (
  arrow: NonNullable<IRPlotAxisLine['arrow']>['negative'] | NonNullable<IRPlotAxisLine['arrow']>['positive'],
): boolean => arrow !== undefined && arrow !== false;

const shouldHideEndpointTickMark = (
  guide: IRPlotAxisGuide,
  projected: number,
  range: readonly [number, number],
  tickLength: number,
): boolean => {
  if (guide.ticks?.endpoint === false) return false;

  const arrow = axisLineConfigOf(guide)?.arrow;
  if (arrow === undefined) return false;

  const endpoint = axisTickEndpointPolicyOf(guide);
  if (endpoint?.hideWhenArrow === false) return false;

  const distance = endpoint?.distance ?? tickLength + 6;
  const [negative, positive] = range;

  return (
    (hasAxisArrowEnd(arrow.negative) && Math.abs(projected - negative) <= distance) ||
    (hasAxisArrowEnd(arrow.positive) && Math.abs(projected - positive) <= distance)
  );
};

const shouldHideEndpointTickLabel = (
  guide: IRPlotAxisGuide,
  projected: number,
  range: readonly [number, number],
  tickLength: number,
): boolean =>
  axisTickEndpointPolicyOf(guide)?.affect === AxisTickEndpointAffect.MarkAndLabel &&
  shouldHideEndpointTickMark(guide, projected, range, tickLength);

const cartesianAxisSideFromEdge = (edge: string): Side => {
  if (edge !== 'top' && edge !== 'right' && edge !== 'bottom' && edge !== 'left') {
    throw new RetikzPlotError(
      `plot: cartesian axis edge placement must be one of top, right, bottom, or left (got "${edge}")`,
    );
  }
  return edge;
};

const cartesianAxisSideOf = (guide: IRPlotAxisGuide, isX: boolean): Side => {
  const placement = guide.placement;
  if (placement === undefined || placement.kind === AxisPlacementKind.Auto) {
    return isX ? 'bottom' : 'left';
  }

  const side =
    placement.kind === AxisPlacementKind.Edge
      ? cartesianAxisSideFromEdge(placement.edge)
      : placement.kind === AxisPlacementKind.Origin
        ? (placement.tickSide ?? (isX ? 'bottom' : 'left'))
        : placement.side;
  const isValid = isX ? side === 'top' || side === 'bottom' : side === 'left' || side === 'right';
  if (!isValid) {
    const axisName = isX ? 'x' : 'y';
    const expected = isX ? 'top or bottom' : 'left or right';
    const qualifier = placement.kind === AxisPlacementKind.Origin ? 'origin axis tickSide' : 'axis only supports';
    throw new RetikzPlotError(
      placement.kind === AxisPlacementKind.Origin
        ? `plot: cartesian ${axisName} ${qualifier} must be ${expected} (got "${side}")`
        : `plot: cartesian ${axisName} ${qualifier} ${expected} side placement (got "${side}")`,
    );
  }

  return side;
};

const cartesian1DPlacementOf = (guide: IRPlotAxisGuide): { sideSign: 1 | -1; offset: number } => {
  const placement = guide.placement;
  if (placement === undefined || placement.kind === AxisPlacementKind.Auto) {
    return { sideSign: 1, offset: 0 };
  }

  if (placement.kind === AxisPlacementKind.Edge) {
    if (placement.edge === 'positive') return { sideSign: 1, offset: placement.offset ?? 0 };
    if (placement.edge === 'negative') return { sideSign: -1, offset: placement.offset ?? 0 };

    throw new RetikzPlotError(
      `plot: cartesian1D axis edge placement only supports "positive" or "negative" (got "${placement.edge}")`,
    );
  }

  throw new RetikzPlotError(
    `plot: cartesian1D axis only supports "auto" or edge placement ("positive" | "negative") (got "${placement.kind}")`,
  );
};

const normalHalfExtentOf = (normal: Readonly<Vector2>, width: number, height: number): number =>
  (Math.abs(normal[0]) * width + Math.abs(normal[1]) * height) / 2;

const buildAxisBaselineLayout = (guide: IRPlotAxisGuide, axisLine: Segment): AxisBaselineLayout | undefined => {
  if (axisLineStyleOf(guide) === false) return undefined;
  const arrow = axisLineArrowsOf(guide);
  return {
    commands: [
      { kind: 'move', to: axisLine[0] },
      { kind: 'line', to: axisLine[1] },
    ],
    ...(arrow !== undefined ? { arrow } : {}),
  };
};

const collectVisibleTickMarkEntries = (
  guide: IRPlotAxisGuide,
  entries: ReadonlyArray<CartesianTickEntry>,
  axisRange: readonly [number, number],
  tickLength: number,
  allowCrossing: boolean,
): Array<CartesianTickEntry> =>
  entries.filter(entry => {
    if (
      allowCrossing &&
      axisCrossingConfigOf(guide)?.tick === AxisCrossingTickPolicy.Hide &&
      isCrossingTickValue(guide, entry.value)
    ) {
      return false;
    }
    return !shouldHideEndpointTickMark(guide, entry.projected, axisRange, tickLength);
  });

/** 笛卡尔一维与二维共用的直线轴布局核心：统一基线、刻度、标签与标题的向量几何排布 */
const layoutStraightAxis = (
  guide: IRPlotAxisGuide,
  {
    textMeasurer: measure,
    fontSize,
    labelGap: configuredLabelGap,
  }: Pick<Cartesian1DGuideContext, 'textMeasurer' | 'fontSize' | 'labelGap'>,
  ticks: { values: ReadonlyArray<IRDataScalarValue>; labels: ReadonlyArray<string> },
  projectScalar: (value: IRDataScalarValue) => number,
  geometry: StraightAxisGeometry,
  options: StraightAxisLayoutOptions,
): CoordinateAxisLayout | null => {
  const { axisRange, lineTangent, uprightTangent, tickShapeTangent, normal, origin, pointAt } = geometry;
  const labelGap = configuredLabelGap ?? DEFAULT_AXIS_LABEL_GAP;
  const tickLength = calculateAxisTickLength(guide);
  const tickLabelGap = axisTickLabelGapOf(guide);
  const tickLineStyle = axisTickLineStyleOf(guide);
  const shapeTickEnabled = hasAxisTickShape(guide);
  const tickLabelStyle = axisTickLabelStyleOf(guide);
  const showLabels = tickLabelStyle !== false;
  const needTickEntries = tickLineStyle !== false || shapeTickEnabled || showLabels;

  const tickEntries: Array<CartesianTickEntry> = needTickEntries
    ? ticks.values.map((value, index) => ({
        value,
        label: ticks.labels[index],
        projected: projectScalar(value),
      }))
    : [];
  const visibleTickMarkEntries =
    tickLineStyle !== false || shapeTickEnabled
      ? collectVisibleTickMarkEntries(guide, tickEntries, axisRange, tickLength, options.allowCrossing)
      : [];

  const baseline = buildAxisBaselineLayout(guide, [pointAt(axisRange[0]), pointAt(axisRange[1])]);
  const tickLines: Array<Segment> | undefined =
    tickLineStyle === false || visibleTickMarkEntries.length === 0
      ? undefined
      : visibleTickMarkEntries.map(entry => {
          const point = pointAt(entry.projected);
          return [point, [point[0] + normal[0] * tickLength, point[1] + normal[1] * tickLength]];
        });
  const tickShapes: Array<AxisTickShapePlacement> | undefined =
    !shapeTickEnabled || visibleTickMarkEntries.length === 0
      ? undefined
      : visibleTickMarkEntries.map(entry => ({
          point: pointAt(entry.projected),
          normal: [normal[0], normal[1]],
          tangent: [tickShapeTangent[0], tickShapeTangent[1]],
        }));

  const tickLabels: Array<AxisTextLayout> = showLabels
    ? (() => {
        const fixedRotate = options.preRotateLabelSupport
          ? (fixedAxisTickLabelRotationOf(guide, uprightTangent) ?? 0)
          : 0;
        const cornerLabels: Array<AxisTextLayout> = [];
        const layoutLabels: Array<AxisTextLayout> = [];

        for (const entry of tickEntries) {
          if (options.allowCrossing && shouldHideCrossingTickLabel(guide, entry.value)) continue;
          if (shouldHideEndpointTickLabel(guide, entry.projected, axisRange, tickLength)) continue;

          const anchor = pointAt(entry.projected);
          const isCornerLabel = options.allowCrossing && shouldUseCrossingCornerLabel(guide, entry.value);
          const size = measure(buildGuideTextMeasurement(entry.label, tickLabelStyle, fontSize));
          let position: Position;
          if (isCornerLabel) {
            const vector = CROSSING_CORNER_VECTOR[axisCrossingCornerOf(guide) ?? AxisCrossingCorner.BottomLeft];
            const distance = tickLength + tickLabelGap + fontSize / 2;
            position = [anchor[0] + vector[0] * distance, anchor[1] + vector[1] * distance];
          } else {
            const box = options.preRotateLabelSupport ? calculateRotatedBoxSize(size, fixedRotate) : size;
            const distance = tickLength + tickLabelGap + normalHalfExtentOf(normal, box.width, box.height);
            position = [anchor[0] + normal[0] * distance, anchor[1] + normal[1] * distance];
          }

          const item: AxisTextLayout = {
            text: entry.label,
            position,
            size,
            ...(isCornerLabel && tickLabelStyle.rotate !== undefined ? { rotate: tickLabelStyle.rotate } : {}),
            ...(tickLabelStyle.textAlign !== undefined ? { textAlign: tickLabelStyle.textAlign } : {}),
          };
          if (isCornerLabel) cornerLabels.push(item);
          else layoutLabels.push(item);
        }

        return [...layoutTickLabels(guide, layoutLabels, options.tickLabelLayoutOptions), ...cornerLabels];
      })()
    : [];

  const title: AxisTextLayout | undefined = (() => {
    const resolvedTitle = axisTitleOf(guide);
    if (resolvedTitle === null) return undefined;

    const rotate = axisTitleRotationOf(resolvedTitle, options.titleFallbackRotation, uprightTangent);
    const titleStyle = axisTitleTextStyleOf(resolvedTitle, lineTangent);
    const titlePadding = resolvedTitle.padding ?? labelGap;
    const unrotatedSize = measure(buildGuideTextMeasurement(resolvedTitle.text, titleStyle, fontSize));
    const titleSize = calculateRotatedBoxSize(unrotatedSize, rotate ?? 0);

    let labelBand = 0;
    for (const label of tickLabels) {
      const size = calculateRotatedBoxSize(label.size, label.rotate ?? 0);
      const normalDistance = Math.abs(
        (label.position[0] - origin[0]) * normal[0] + (label.position[1] - origin[1]) * normal[1],
      );
      const band = normalDistance + normalHalfExtentOf(normal, size.width, size.height);
      if (band > labelBand) labelBand = band;
    }

    const labelOffset =
      Math.max(tickLength, labelBand) + titlePadding + normalHalfExtentOf(normal, titleSize.width, titleSize.height);
    const placementRatio = pathLabelPositionRatioOf(resolvedTitle.placement);
    const basePoint = pointAt(axisRange[0] + (axisRange[1] - axisRange[0]) * placementRatio);
    const basePosition: Position = [basePoint[0] + normal[0] * labelOffset, basePoint[1] + normal[1] * labelOffset];
    const position = calculateShiftedAxisTitlePosition(basePosition, lineTangent, normal, resolvedTitle.shift);

    return {
      text: resolvedTitle.text,
      position,
      size: unrotatedSize,
      ...(rotate !== undefined ? { rotate } : {}),
      ...(titleStyle.textAlign !== undefined ? { textAlign: titleStyle.textAlign } : {}),
    };
  })();

  return finalizeAxisLayout({
    ...(baseline !== undefined ? { baseline } : {}),
    ...(tickLines !== undefined ? { tickLines } : {}),
    ...(tickShapes !== undefined ? { tickShapes } : {}),
    tickLabels,
    ...(title !== undefined ? { title } : {}),
  });
};

/** 二维笛卡尔坐标轴几何布局：水平 / 垂直基线 + 刻度 + 标签与标题 */
export const layoutCartesianAxis = (
  guide: IRPlotAxisGuide,
  guideContext: CartesianGuideContext,
): CoordinateAxisLayout | null => {
  const { plotArea, xTicks, yTicks, projectX, projectY } = guideContext;
  const left = plotArea.x;
  const right = plotArea.x + plotArea.width;
  const top = plotArea.y;
  const bottom = plotArea.y + plotArea.height;

  const isX = guide.dimension === 'x';
  const ticks = isX ? xTicks : yTicks;
  const project = isX ? projectX : projectY;
  const side = cartesianAxisSideOf(guide, isX);
  const offset =
    guide.placement?.kind === AxisPlacementKind.Side ||
    guide.placement?.kind === AxisPlacementKind.Edge ||
    guide.placement?.kind === AxisPlacementKind.Origin
      ? (guide.placement.offset ?? 0)
      : 0;
  const originPlacement = guide.placement?.kind === AxisPlacementKind.Origin ? guide.placement : undefined;
  const originValue = originPlacement?.origin ?? 0;
  const axisY =
    originPlacement !== undefined && isX
      ? projectY.map(originValue) + (side === 'top' ? -offset : offset)
      : side === 'top'
        ? top - offset
        : bottom + offset;
  const axisX =
    originPlacement !== undefined && !isX
      ? projectX.map(originValue) + (side === 'left' ? -offset : offset)
      : side === 'right'
        ? right + offset
        : left - offset;
  const tickDirection = side === 'top' || side === 'left' ? -1 : 1;

  const [rangeStart, rangeEnd] = project.range;
  const axisRange: readonly [number, number] = isX
    ? rangeStart <= rangeEnd
      ? [left, right]
      : [right, left]
    : rangeStart >= rangeEnd
      ? [bottom, top]
      : [top, bottom];
  const pointAt = (scalar: number): Position => (isX ? [scalar, axisY] : [axisX, scalar]);
  const start = pointAt(axisRange[0]);
  const end = pointAt(axisRange[1]);
  const lineTangent = vector2.normalize([end[0] - start[0], end[1] - start[1]], [0, 0]);
  // 水平反转轴的切向为 (-1, 0)，文字旋转规范为正立 (+1, 0) 以避免 180° 倒置或产生 -0 角度
  const uprightTangent: Vector2 =
    isX && lineTangent[0] < 0 && Math.abs(lineTangent[1]) <= 1e-6 ? [-lineTangent[0], 0] : lineTangent;
  const normal: Vector2 = isX ? [0, tickDirection] : [tickDirection, 0];

  return layoutStraightAxis(
    guide,
    guideContext,
    ticks,
    value => project.map(value),
    {
      axisRange,
      lineTangent,
      uprightTangent,
      tickShapeTangent: lineTangent,
      normal,
      origin: isX ? [left, axisY] : [axisX, top],
      pointAt,
    },
    {
      allowCrossing: true,
      preRotateLabelSupport: false,
      titleFallbackRotation: isX ? undefined : side === 'right' ? -90 : 90,
      tickLabelLayoutOptions: {
        mode: isX ? 'cartesian-x' : 'cartesian-y',
        axis: isX ? 'x' : 'y',
        axisRange: isX ? [left, right] : [top, bottom],
        sideNormal: normal,
        axisTangent: uprightTangent,
      },
    },
  );
};

/** 一维笛卡尔任意方向直线轴几何布局；无二维绘图区，不产出网格 */
export const layoutCartesian1DAxis = (
  guide: IRPlotAxisGuide,
  guideContext: Cartesian1DGuideContext,
  frame: Cartesian1DCoordinateFrame,
): CoordinateAxisLayout | null => {
  if (guide.crossing !== undefined && guide.crossing !== false) {
    throw new RetikzPlotError('plot: axis crossing is only supported for cartesian2D axes');
  }

  const scale = frame.roles.x.scale;
  const { sideSign, offset } = cartesian1DPlacementOf(guide);
  const uprightTangent = calculateUnitDirection(frame.angle);
  const normal = calculateRightHandNormal(uprightTangent, sideSign);
  const shiftedOrigin: Position = [frame.origin[0] + normal[0] * offset, frame.origin[1] + normal[1] * offset];
  const [rangeStart, rangeEnd] = scale.range;
  const axisRange: readonly [number, number] = [rangeStart, rangeEnd];
  const lineTangent: Readonly<Vector2> =
    rangeEnd >= rangeStart ? uprightTangent : [-uprightTangent[0], -uprightTangent[1]];

  return layoutStraightAxis(
    guide,
    guideContext,
    guideContext.xTicks,
    value => scale.map(value),
    {
      axisRange,
      lineTangent,
      uprightTangent,
      tickShapeTangent: uprightTangent,
      normal,
      origin: shiftedOrigin,
      pointAt: scalar => [shiftedOrigin[0] + uprightTangent[0] * scalar, shiftedOrigin[1] + uprightTangent[1] * scalar],
    },
    {
      allowCrossing: false,
      preRotateLabelSupport: true,
      titleFallbackRotation: undefined,
      tickLabelLayoutOptions: {
        mode: 'generic',
        axis: 'both',
        axisTangent: uprightTangent,
        autoRotateNormal: normal,
      },
    },
  );
};
