import type { Side } from '@retikz/core';
import type { IRDataScalarValue } from '@retikz/data';
import { vector2 } from '@retikz/math';
import type { Position, Vector2 } from '@retikz/math';

import type {
  AxisBaselineLayout,
  AxisTextLayout,
  AxisTickShapePlacement,
  CoordinateAxisLayout,
} from '../../../../contract';
import { RetikzPlotError } from '../../../../error';
import type { Cartesian1DCoordinateFrame, Cartesian1DGuideContext, CartesianGuideContext } from '../../../../geometry';
import {
  axisTitlePlacementRatioOf,
  calculateShiftedAxisTitlePosition,
  defaultOriginAxisTickSideOf,
} from '../../../../geometry';
import type { IRPlotAxisGuide } from '../../../../schemas';
import {
  AxisCrossingCorner,
  AxisCrossingLabelPolicy,
  AxisCrossingTickPolicy,
  AxisPlacementKind,
  AxisTickEndpointAffect,
} from '../../../../schemas';
import {
  DEFAULT_AXIS_LABEL_GAP,
  buildGuideTextMeasurement,
  calculateRightHandNormal,
  calculateRotatedBoxSize,
  calculateUnitDirection,
} from '../../../../shared';
import type { AxisLineToken, AxisTicksToken, Segment } from '../../_shared';
import {
  axisLineArrowsOf,
  axisLineStyleOf,
  axisLineTokenOf,
  axisTickLabelGapOf,
  axisTickLabelStyleOf,
  calculateAxisTickLength,
  axisTickLineStyleOf,
  axisTitleOf,
  axisTitleRotationOf,
  axisTitleTextStyleOf,
  finalizeAxisLayout,
  fixedAxisTickLabelRotationOf,
  hasAxisTickShape,
  layoutTickLabels,
} from '../../_shared';

type AxisCrossingToken = Exclude<NonNullable<IRPlotAxisGuide['crossing']>, false>;

type AxisTickEndpointPolicyToken = Exclude<NonNullable<AxisTicksToken['endpoint']>, false>;

type AxisGuideValue = IRDataScalarValue;

const axisCrossingTokenOf = (guide: IRPlotAxisGuide): AxisCrossingToken | undefined =>
  guide.crossing !== undefined && guide.crossing !== false ? guide.crossing : undefined;

const axisCrossingCornerOf = (guide: IRPlotAxisGuide): AxisCrossingCorner | undefined => {
  const crossing = axisCrossingTokenOf(guide);
  return crossing !== undefined && crossing.label === AxisCrossingLabelPolicy.Corner ? crossing.corner : undefined;
};

const axisCrossingValueOf = (guide: IRPlotAxisGuide): AxisGuideValue | undefined => {
  const crossing = axisCrossingTokenOf(guide);
  return crossing === undefined ? undefined : (crossing.value ?? 0);
};

const isAxisGuideValueEqual = (a: AxisGuideValue, b: AxisGuideValue): boolean =>
  typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-6 : String(a) === String(b);

const isCrossingTickValue = (guide: IRPlotAxisGuide, value: AxisGuideValue): boolean => {
  const crossingValue = axisCrossingValueOf(guide);
  return crossingValue !== undefined && isAxisGuideValueEqual(crossingValue, value);
};

const shouldHideCrossingTickMark = (guide: IRPlotAxisGuide, value: AxisGuideValue): boolean =>
  axisCrossingTokenOf(guide)?.tick === AxisCrossingTickPolicy.Hide && isCrossingTickValue(guide, value);

const shouldHideCrossingTickLabel = (guide: IRPlotAxisGuide, value: AxisGuideValue): boolean =>
  axisCrossingTokenOf(guide)?.label === AxisCrossingLabelPolicy.Hide && isCrossingTickValue(guide, value);

const shouldUseCrossingCornerLabel = (guide: IRPlotAxisGuide, value: AxisGuideValue): boolean =>
  axisCrossingTokenOf(guide)?.label === AxisCrossingLabelPolicy.Corner && isCrossingTickValue(guide, value);

const crossingCornerVectorOf = (
  corner: Extract<AxisCrossingToken, { label: 'corner' }>['corner'],
): Readonly<Vector2> => {
  switch (corner) {
    case AxisCrossingCorner.TopLeft:
      return [-1, -1];
    case AxisCrossingCorner.TopRight:
      return [1, -1];
    case AxisCrossingCorner.BottomRight:
      return [1, 1];
    default:
      return [-1, 1];
  }
};

const axisTickEndpointPolicyOf = (guide: IRPlotAxisGuide): AxisTickEndpointPolicyToken | undefined => {
  const endpoint = guide.ticks?.endpoint;
  return endpoint !== undefined && endpoint !== false ? endpoint : undefined;
};

const hasAxisArrowEnd = (
  arrow: NonNullable<AxisLineToken['arrow']>['negative'] | NonNullable<AxisLineToken['arrow']>['positive'],
): boolean => arrow !== undefined && arrow !== false;

const shouldHideEndpointTickMark = (
  guide: IRPlotAxisGuide,
  projected: number,
  range: readonly [number, number],
  tickLength: number,
): boolean => {
  if (guide.ticks?.endpoint === false) return false;

  const arrow = axisLineTokenOf(guide)?.arrow;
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

const unitVectorOf = (vector: Readonly<Vector2>): Vector2 => vector2.normalize([vector[0], vector[1]], [0, 0]);

const cartesianAxisSideFromEdge = (edge: string): Side => {
  if (edge !== 'top' && edge !== 'right' && edge !== 'bottom' && edge !== 'left') {
    throw new RetikzPlotError(
      `plot: cartesian axis edge placement must be one of top, right, bottom, or left (got "${edge}")`,
    );
  }

  return edge;
};

const cartesianAxisSideOf = (guide: IRPlotAxisGuide, isX: boolean): Side => {
  const assertCartesianAxisSideCompatible = (side: Side, isXAxis: boolean): void => {
    if (isXAxis && side !== 'top' && side !== 'bottom') {
      throw new RetikzPlotError(`plot: cartesian x axis only supports top or bottom side placement (got "${side}")`);
    }

    if (!isXAxis && side !== 'left' && side !== 'right') {
      throw new RetikzPlotError(`plot: cartesian y axis only supports left or right side placement (got "${side}")`);
    }
  };

  const placement = guide.placement;
  if (placement === undefined || placement.kind === AxisPlacementKind.Auto) {
    return isX ? 'bottom' : 'left';
  }

  const side =
    placement.kind === AxisPlacementKind.Edge
      ? cartesianAxisSideFromEdge(placement.edge)
      : placement.kind === AxisPlacementKind.Origin
        ? (placement.tickSide ?? defaultOriginAxisTickSideOf(isX ? 'x' : 'y'))
        : placement.side;
  if (placement.kind === AxisPlacementKind.Origin) {
    if (isX && side !== 'top' && side !== 'bottom') {
      throw new RetikzPlotError(`plot: cartesian x origin axis tickSide must be top or bottom (got "${side}")`);
    }

    if (!isX && side !== 'left' && side !== 'right') {
      throw new RetikzPlotError(`plot: cartesian y origin axis tickSide must be left or right (got "${side}")`);
    }
  }

  assertCartesianAxisSideCompatible(side, isX);

  return side;
};

const axisPlacementOffsetOf = (guide: IRPlotAxisGuide): number =>
  guide.placement?.kind === AxisPlacementKind.Side ||
  guide.placement?.kind === AxisPlacementKind.Edge ||
  guide.placement?.kind === AxisPlacementKind.Origin
    ? (guide.placement.offset ?? 0)
    : 0;

/** y 轴标题默认旋转：让文字局部顶部朝向轴线 */
const cartesianYAxisTitleRotateOf = (side: Side): number => (side === 'right' ? -90 : 90);

type CartesianTickEntry = {
  value: AxisGuideValue;
  label: string;
  projected: number;
};

type Cartesian1DGeometry = Readonly<{
  tangent: Readonly<Vector2>;
  normal: Readonly<Vector2>;
  shiftedOrigin: Readonly<Position>;
  axisRange: readonly [number, number];
  pointAtScalar: (scalar: number) => Position;
}>;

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
): Array<CartesianTickEntry> =>
  entries.filter(entry => {
    if (shouldHideCrossingTickMark(guide, entry.value)) return false;
    return !shouldHideEndpointTickMark(guide, entry.projected, axisRange, tickLength);
  });

const buildCartesian1DTickLabels = (
  guide: IRPlotAxisGuide,
  ctx: Cartesian1DGuideContext,
  entries: ReadonlyArray<CartesianTickEntry>,
  geometry: Cartesian1DGeometry,
): Array<AxisTextLayout> => {
  const tickLabelStyle = axisTickLabelStyleOf(guide);
  if (tickLabelStyle === false) return [];

  const measure = ctx.textMeasurer;
  const { fontSize } = ctx;
  const tickLength = calculateAxisTickLength(guide);
  const tickLabelGap = axisTickLabelGapOf(guide);
  const fixedRotate = fixedAxisTickLabelRotationOf(guide, geometry.tangent) ?? 0;
  const cornerLabels: Array<AxisTextLayout> = [];
  const layoutLabels: Array<AxisTextLayout> = [];

  for (const entry of entries) {
    if (shouldHideCrossingTickLabel(guide, entry.value)) continue;
    if (shouldHideEndpointTickLabel(guide, entry.projected, geometry.axisRange, tickLength)) continue;

    const point = geometry.pointAtScalar(entry.projected);
    const isCornerLabel = shouldUseCrossingCornerLabel(guide, entry.value);
    const size = measure(buildGuideTextMeasurement(entry.label, tickLabelStyle, fontSize));
    const position: Position = isCornerLabel
      ? (() => {
          const vector = crossingCornerVectorOf(axisCrossingCornerOf(guide));
          const distance = tickLength + tickLabelGap + fontSize / 2;
          return [point[0] + vector[0] * distance, point[1] + vector[1] * distance];
        })()
      : (() => {
          const rotated = calculateRotatedBoxSize(size, fixedRotate);
          const support =
            (Math.abs(geometry.normal[0]) * rotated.width + Math.abs(geometry.normal[1]) * rotated.height) / 2;
          const distance = tickLength + tickLabelGap + support;
          return [point[0] + geometry.normal[0] * distance, point[1] + geometry.normal[1] * distance];
        })();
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

  return [
    ...layoutTickLabels(guide, layoutLabels, {
      mode: 'generic',
      axis: 'both',
      axisTangent: geometry.tangent,
      autoRotateNormal: geometry.normal,
    }),
    ...cornerLabels,
  ];
};

const buildCartesian1DTitleLayout = (
  guide: IRPlotAxisGuide,
  ctx: Cartesian1DGuideContext,
  labels: ReadonlyArray<AxisTextLayout>,
  geometry: Cartesian1DGeometry,
): AxisTextLayout | undefined => {
  const title = axisTitleOf(guide);
  if (title === null) return undefined;

  const measure = ctx.textMeasurer;
  const { fontSize, labelGap: configuredLabelGap } = ctx;
  const labelGap = configuredLabelGap ?? DEFAULT_AXIS_LABEL_GAP;
  const tickLength = calculateAxisTickLength(guide);

  const lineTangent: Readonly<Vector2> =
    geometry.axisRange[1] >= geometry.axisRange[0] ? geometry.tangent : [-geometry.tangent[0], -geometry.tangent[1]];

  // 1D 轴省略或 auto 连续保持屏幕水平，不随角度跳变；旋转基于正立轴向，锚点与沿轴偏移跟随数据递增方向
  const rotate = axisTitleRotationOf(title, undefined, geometry.tangent);
  const titleStyle = axisTitleTextStyleOf(title, lineTangent);
  const titlePadding = title.padding ?? labelGap;
  const unrotatedSize = measure(buildGuideTextMeasurement(title.text, titleStyle, fontSize));
  const titleSize = calculateRotatedBoxSize(unrotatedSize, rotate ?? 0);

  let labelBand = 0;
  for (const label of labels) {
    const size = calculateRotatedBoxSize(label.size, label.rotate ?? 0);
    const position = label.position;
    const normalDistance =
      (position[0] - geometry.shiftedOrigin[0]) * geometry.normal[0] +
      (position[1] - geometry.shiftedOrigin[1]) * geometry.normal[1];
    const halfExtent = (Math.abs(geometry.normal[0]) * size.width + Math.abs(geometry.normal[1]) * size.height) / 2;
    const band = Math.max(0, normalDistance) + halfExtent;
    if (band > labelBand) labelBand = band;
  }

  const titleSupport =
    (Math.abs(geometry.normal[0]) * titleSize.width + Math.abs(geometry.normal[1]) * titleSize.height) / 2;
  const labelOffset = Math.max(tickLength, labelBand) + titlePadding + titleSupport;
  const placementRatio = axisTitlePlacementRatioOf(title.placement);
  const baseScalar = geometry.axisRange[0] + (geometry.axisRange[1] - geometry.axisRange[0]) * placementRatio;
  const basePoint = geometry.pointAtScalar(baseScalar);
  const basePosition: Position = [
    basePoint[0] + geometry.normal[0] * labelOffset,
    basePoint[1] + geometry.normal[1] * labelOffset,
  ];
  const position = calculateShiftedAxisTitlePosition(basePosition, lineTangent, geometry.normal, title.shift);

  return {
    text: title.text,
    position,
    size: unrotatedSize,
    ...(rotate !== undefined ? { rotate } : {}),
    ...(titleStyle.textAlign !== undefined ? { textAlign: titleStyle.textAlign } : {}),
  };
};

/** 二维笛卡尔坐标轴几何布局：水平 / 垂直基线 + 刻度 + 标签与标题 */
export const layoutCartesianAxis = (
  guide: IRPlotAxisGuide,
  guideContext: CartesianGuideContext,
): CoordinateAxisLayout | null => {
  const measure = guideContext.textMeasurer;

  const { plotArea, fontSize, labelGap: configuredLabelGap, xTicks, yTicks, projectX, projectY } = guideContext;
  const labelGap = configuredLabelGap ?? DEFAULT_AXIS_LABEL_GAP;
  const left = plotArea.x;
  const right = plotArea.x + plotArea.width;
  const top = plotArea.y;
  const bottom = plotArea.y + plotArea.height;
  const tickLength = calculateAxisTickLength(guide);
  const tickLabelGap = axisTickLabelGapOf(guide);
  const tickLabelStyle = axisTickLabelStyleOf(guide);
  const showLabels = tickLabelStyle !== false;

  const isX = guide.dimension === 'x';
  const ticks = isX ? xTicks : yTicks;
  const project = isX ? projectX : projectY;
  const side = cartesianAxisSideOf(guide, isX);
  const offset = axisPlacementOffsetOf(guide);
  const originPlacement = guide.placement?.kind === AxisPlacementKind.Origin ? guide.placement : undefined;
  const originValue = originPlacement?.origin ?? 0;
  const axisY =
    originPlacement !== undefined && isX
      ? projectY.coordinate(originValue) + (side === 'top' ? -offset : offset)
      : side === 'top'
        ? top - offset
        : bottom + offset;
  const axisX =
    originPlacement !== undefined && !isX
      ? projectX.coordinate(originValue) + (side === 'left' ? -offset : offset)
      : side === 'right'
        ? right + offset
        : left - offset;
  const tickDirection = side === 'top' || side === 'left' ? -1 : 1;

  const axisLine: Segment = (() => {
    const [rangeStart, rangeEnd] = project.range();

    return isX
      ? rangeStart <= rangeEnd
        ? [
            [left, axisY],
            [right, axisY],
          ]
        : [
            [right, axisY],
            [left, axisY],
          ]
      : rangeStart >= rangeEnd
        ? [
            [axisX, bottom],
            [axisX, top],
          ]
        : [
            [axisX, top],
            [axisX, bottom],
          ];
  })();
  const axisRange: readonly [number, number] = isX
    ? [axisLine[0][0], axisLine[1][0]]
    : [axisLine[0][1], axisLine[1][1]];
  const axisTangent = unitVectorOf([axisLine[1][0] - axisLine[0][0], axisLine[1][1] - axisLine[0][1]]);
  // 水平反转轴的切向为 (-1, 0)，文字旋转规范为正立 (+1, 0) 以避免 180° 倒置或产生 -0 角度
  const uprightAxisTangent: Vector2 =
    isX && axisTangent[0] < 0 && Math.abs(axisTangent[1]) <= 1e-6 ? [-axisTangent[0], 0] : axisTangent;

  const tickLineStyle = axisTickLineStyleOf(guide);
  const shapeTickEnabled = hasAxisTickShape(guide);
  const needTickEntries = tickLineStyle !== false || shapeTickEnabled || showLabels;
  const tickEntries: Array<CartesianTickEntry> = needTickEntries
    ? ticks.values.map((value, index) => ({
        value,
        label: ticks.labels[index],
        projected: project.coordinate(value),
      }))
    : [];
  const visibleTickMarkEntries =
    tickLineStyle !== false || shapeTickEnabled
      ? collectVisibleTickMarkEntries(guide, tickEntries, axisRange, tickLength)
      : [];
  const baseline = buildAxisBaselineLayout(guide, axisLine);
  const tickLines: Array<Segment> | undefined =
    tickLineStyle === false || visibleTickMarkEntries.length === 0
      ? undefined
      : visibleTickMarkEntries.map(entry => {
          const p = entry.projected;
          return isX
            ? [
                [p, axisY],
                [p, axisY + tickDirection * tickLength],
              ]
            : [
                [axisX, p],
                [axisX + tickDirection * tickLength, p],
              ];
        });
  const tickShapes: Array<AxisTickShapePlacement> | undefined =
    !shapeTickEnabled || visibleTickMarkEntries.length === 0
      ? undefined
      : visibleTickMarkEntries.map(entry => {
          const p = entry.projected;
          return isX
            ? { point: [p, axisY], normal: [0, tickDirection], tangent: axisTangent }
            : { point: [axisX, p], normal: [tickDirection, 0], tangent: axisTangent };
        });

  const tickLabels: Array<AxisTextLayout> = showLabels
    ? (() => {
        const cornerLabels: Array<AxisTextLayout> = [];
        const layoutLabels = tickEntries.flatMap((entry): Array<AxisTextLayout> => {
          if (shouldHideCrossingTickLabel(guide, entry.value)) return [];
          if (shouldHideEndpointTickLabel(guide, entry.projected, axisRange, tickLength)) return [];

          const p = entry.projected;
          const text = entry.label;
          const isCornerLabel = shouldUseCrossingCornerLabel(guide, entry.value);
          const size = measure(buildGuideTextMeasurement(text, tickLabelStyle, fontSize));
          const position: Position = (() => {
            if (isCornerLabel) {
              const vector = crossingCornerVectorOf(axisCrossingCornerOf(guide));
              const distance = tickLength + tickLabelGap + fontSize / 2;

              return isX
                ? [p + vector[0] * distance, axisY + vector[1] * distance]
                : [axisX + vector[0] * distance, p + vector[1] * distance];
            }

            return isX
              ? [p, axisY + tickDirection * (tickLength + tickLabelGap + size.height / 2)]
              : [axisX + tickDirection * (tickLength + tickLabelGap + size.width / 2), p];
          })();
          const item: AxisTextLayout = {
            text,
            position,
            size,
            ...(isCornerLabel && tickLabelStyle.rotate !== undefined ? { rotate: tickLabelStyle.rotate } : {}),
            ...(tickLabelStyle.textAlign !== undefined ? { textAlign: tickLabelStyle.textAlign } : {}),
          };
          if (isCornerLabel) {
            cornerLabels.push(item);
            return [];
          }

          return [item];
        });

        return [
          ...layoutTickLabels(guide, layoutLabels, {
            mode: isX ? 'cartesian-x' : 'cartesian-y',
            axis: isX ? 'x' : 'y',
            axisRange: isX ? [left, right] : [top, bottom],
            sideNormal: isX ? [0, tickDirection] : [tickDirection, 0],
            axisTangent: uprightAxisTangent,
          }),
          ...cornerLabels,
        ];
      })()
    : [];

  const title: AxisTextLayout | undefined = (() => {
    const resolvedTitle = axisTitleOf(guide);
    if (resolvedTitle === null) return undefined;

    const rotate = axisTitleRotationOf(
      resolvedTitle,
      isX ? undefined : cartesianYAxisTitleRotateOf(side),
      uprightAxisTangent,
    );
    const titleStyle = axisTitleTextStyleOf(resolvedTitle, axisTangent);
    const titlePadding = resolvedTitle.padding ?? labelGap;
    const unrotatedSize = measure(buildGuideTextMeasurement(resolvedTitle.text, titleStyle, fontSize));
    const titleSize = calculateRotatedBoxSize(unrotatedSize, rotate ?? 0);
    const labelBand = Math.max(
      0,
      ...tickLabels.map(label => {
        const size = calculateRotatedBoxSize(label.size, label.rotate ?? 0);
        const position = label.position;
        return isX ? Math.abs(position[1] - axisY) + size.height / 2 : Math.abs(position[0] - axisX) + size.width / 2;
      }),
    );
    const labelOffset = Math.max(tickLength, labelBand) + titlePadding + (isX ? titleSize.height : titleSize.width) / 2;
    const placementRatio = axisTitlePlacementRatioOf(resolvedTitle.placement);
    const baseX = axisLine[0][0] + (axisLine[1][0] - axisLine[0][0]) * placementRatio;
    const baseY = axisLine[0][1] + (axisLine[1][1] - axisLine[0][1]) * placementRatio;
    const axisNormal: Vector2 = isX ? [0, tickDirection] : [tickDirection, 0];
    const basePosition: Position = isX
      ? [baseX, baseY + tickDirection * labelOffset]
      : [baseX + tickDirection * labelOffset, baseY];
    const position = calculateShiftedAxisTitlePosition(basePosition, axisTangent, axisNormal, resolvedTitle.shift);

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

/** 一维笛卡尔任意方向直线轴几何布局；无二维绘图区，不产出网格 */
export const layoutCartesian1DAxis = (
  guide: IRPlotAxisGuide,
  guideContext: Cartesian1DGuideContext,
  frame: Cartesian1DCoordinateFrame,
): CoordinateAxisLayout | null => {
  if (guide.crossing !== undefined && guide.crossing !== false) {
    throw new RetikzPlotError('plot: axis crossing is only supported for cartesian2D axes');
  }
  const scale = frame.primary;
  const { sideSign, offset } = cartesian1DPlacementOf(guide);

  const tangent = calculateUnitDirection(frame.angle);
  const normal = calculateRightHandNormal(tangent, sideSign);
  const shiftedOrigin: Position = [frame.origin[0] + normal[0] * offset, frame.origin[1] + normal[1] * offset];
  const pointAtScalar = (scalar: number): Position => [
    shiftedOrigin[0] + tangent[0] * scalar,
    shiftedOrigin[1] + tangent[1] * scalar,
  ];

  const [rangeStart, rangeEnd] = scale.range();
  const axisRange: readonly [number, number] = [rangeStart, rangeEnd];
  const geometry: Cartesian1DGeometry = { tangent, normal, shiftedOrigin, axisRange, pointAtScalar };

  const tickLength = calculateAxisTickLength(guide);
  const tickLineStyle = axisTickLineStyleOf(guide);
  const shapeTickEnabled = hasAxisTickShape(guide);
  const showLabels = axisTickLabelStyleOf(guide) !== false;
  const needTickEntries = tickLineStyle !== false || shapeTickEnabled || showLabels;
  const tickEntries: Array<CartesianTickEntry> = needTickEntries
    ? guideContext.xTicks.values.map((value, index) => ({
        value,
        label: guideContext.xTicks.labels[index],
        projected: scale.coordinate(value),
      }))
    : [];
  const visibleTickMarkEntries =
    tickLineStyle !== false || shapeTickEnabled
      ? collectVisibleTickMarkEntries(guide, tickEntries, axisRange, tickLength)
      : [];

  const baseline = buildAxisBaselineLayout(guide, [pointAtScalar(axisRange[0]), pointAtScalar(axisRange[1])]);
  const tickLines: Array<Segment> | undefined =
    tickLineStyle === false || visibleTickMarkEntries.length === 0
      ? undefined
      : visibleTickMarkEntries.map(entry => {
          const point = pointAtScalar(entry.projected);
          return [point, [point[0] + normal[0] * tickLength, point[1] + normal[1] * tickLength]];
        });
  const tickShapes: Array<AxisTickShapePlacement> | undefined =
    !shapeTickEnabled || visibleTickMarkEntries.length === 0
      ? undefined
      : visibleTickMarkEntries.map(entry => ({
          point: pointAtScalar(entry.projected),
          normal,
          tangent,
        }));

  const tickLabels = buildCartesian1DTickLabels(guide, guideContext, tickEntries, geometry);
  const title = buildCartesian1DTitleLayout(guide, guideContext, tickLabels, geometry);

  return finalizeAxisLayout({
    ...(baseline !== undefined ? { baseline } : {}),
    ...(tickLines !== undefined ? { tickLines } : {}),
    ...(tickShapes !== undefined ? { tickShapes } : {}),
    tickLabels,
    ...(title !== undefined ? { title } : {}),
  });
};
