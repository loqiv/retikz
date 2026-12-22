import type { IRNode, IRPath, IRScope } from '@retikz/core';
import type { IRDataScalarValue } from '@retikz/data';
import { vector2 } from '@retikz/math';
import type { BoundsRect, Position, Vector2 } from '@retikz/math';

import type {
  Cartesian1DCoordinateFrame,
  GuideContext,
  LoweredGuide,
  PositionScale,
  ProvenanceContext,
  TickSet,
} from '../../contract';
import { RetikzPlotError } from '../../error';
import { defaultOriginAxisTickSideOf } from '../../providers';
import type { IRPlotAxisGuide } from '../../schemas';
import {
  AxisCardinalSide,
  AxisCrossingCorner,
  AxisCrossingLabelPolicy,
  AxisCrossingTickPolicy,
  AxisLineExtentTarget,
  AxisPlacementKind,
  AxisTickEndpointAffect,
} from '../../schemas';
import {
  DEFAULT_AXIS_LABEL_GAP,
  guideTextMeasurementOf,
  guideTextSourceProps,
  rightHandNormalOf,
  unitDirectionOf,
} from '../../shared';
import type { Segment, AxisLineToken, AxisTicksToken } from './axis-shared';
import {
  axisLineStyleOf,
  axisLineTokenOf,
  axisTickLengthOf,
  axisTickLineStyleOf,
  axisTitlePlacementRatioOf,
  axisTitleRotateOf,
  shiftedAxisTitlePosition,
  axisTitleTextStyleOf,
  axisTickShapeNodesOf,
  hasAxisTickShape,
  axisTickLabelStyleOf,
  axisTickLabelGapOf,
  axisTitleOf,
  axisGridTokenOf,
  axisMinorGridTokenOf,
  axisGridStyleOf,
  gridCoordinateOf,
  calculateAxisGridCoordinates,
  filterOverlappingGridCoordinates,
  segmentsToPath,
  guideScopeProps,
} from './axis-shared';
import {
  fixedAxisTickLabelRotateOf,
  rotatedLabelSizeOf,
  rotatedSizeOf,
  nodePointOf,
  layoutTickLabelNodes,
} from './tick-label';

/** 将显式启用的坐标轴端点转换为 Core 箭头 */
const axisLineArrowsOf = (guide: IRPlotAxisGuide): IRPath['arrow'] => {
  const source = axisLineTokenOf(guide)?.arrow;
  if (source === undefined) return undefined;
  const arrow: NonNullable<IRPath['arrow']> = {};
  if (source.negative !== undefined && source.negative !== false)
    arrow.start = source.negative === true ? {} : source.negative;
  if (source.positive !== undefined && source.positive !== false)
    arrow.end = source.positive === true ? {} : source.positive;
  return arrow;
};

type AxisCrossingToken = Exclude<NonNullable<IRPlotAxisGuide['crossing']>, false>;

type AxisTickEndpointPolicyToken = Exclude<NonNullable<AxisTicksToken['endpoint']>, false>;

type AxisGuideValue = IRDataScalarValue;

const axisCrossingTokenOf = (guide: IRPlotAxisGuide): AxisCrossingToken | undefined =>
  guide.crossing !== undefined && guide.crossing !== false ? guide.crossing : undefined;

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

const crossingCornerVectorOf = (corner: AxisCrossingToken['corner']): Readonly<Vector2> => {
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

type CartesianAxisSide = 'top' | 'right' | 'bottom' | 'left';

const cartesianAxisSideFromEdge = (edge: string): CartesianAxisSide => {
  if (
    edge !== AxisCardinalSide.Top &&
    edge !== AxisCardinalSide.Right &&
    edge !== AxisCardinalSide.Bottom &&
    edge !== AxisCardinalSide.Left
  ) {
    throw new RetikzPlotError(
      `plot: cartesian axis edge placement must be one of top, right, bottom, or left (got "${edge}")`,
    );
  }

  return edge;
};

const cartesianAxisSideOf = (guide: IRPlotAxisGuide, isX: boolean): CartesianAxisSide => {
  const assertCartesianAxisSideCompatible = (side: CartesianAxisSide, isXAxis: boolean): void => {
    if (isXAxis && side !== AxisCardinalSide.Top && side !== AxisCardinalSide.Bottom) {
      throw new RetikzPlotError(`plot: cartesian x axis only supports top or bottom side placement (got "${side}")`);
    }

    if (!isXAxis && side !== AxisCardinalSide.Left && side !== AxisCardinalSide.Right) {
      throw new RetikzPlotError(`plot: cartesian y axis only supports left or right side placement (got "${side}")`);
    }
  };

  const placement = guide.placement;
  if (placement === undefined || placement.kind === AxisPlacementKind.Auto) {
    return isX ? AxisCardinalSide.Bottom : AxisCardinalSide.Left;
  }

  const side =
    placement.kind === AxisPlacementKind.Edge
      ? cartesianAxisSideFromEdge(placement.edge)
      : placement.kind === AxisPlacementKind.Origin
        ? (placement.tickSide ?? defaultOriginAxisTickSideOf(isX ? 'x' : 'y'))
        : placement.side;
  if (placement.kind === AxisPlacementKind.Origin) {
    if (isX && side !== AxisCardinalSide.Top && side !== AxisCardinalSide.Bottom) {
      throw new RetikzPlotError(`plot: cartesian x origin axis tickSide must be top or bottom (got "${side}")`);
    }

    if (!isX && side !== AxisCardinalSide.Left && side !== AxisCardinalSide.Right) {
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
const cartesianYAxisTitleRotateOf = (side: CartesianAxisSide): number => (side === AxisCardinalSide.Right ? -90 : 90);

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

const buildAxisLinePath = (guide: IRPlotAxisGuide, axisLine: Segment): IRPath | null => {
  const axisLineStyle = axisLineStyleOf(guide);
  if (axisLineStyle === false) return null;

  const path = segmentsToPath([axisLine], axisLineStyle);
  const arrow = axisLineArrowsOf(guide);
  return path !== null && arrow !== undefined ? { ...path, arrow } : path;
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

const buildAxisLayerScope = (
  guide: IRPlotAxisGuide,
  children: Array<IRPath | IRNode>,
  context: ProvenanceContext | undefined,
): IRScope | null =>
  children.length > 0
    ? {
        type: 'scope',
        ...guideScopeProps(guide, 'axis', context),
        children,
        defaults: {
          path: { style: { stroke: 'currentColor' } },
          node: { style: { stroke: 'none', fill: 'none' }, layout: { padding: 0 } },
        },
      }
    : null;

const buildCartesian1DTickLabels = (
  guide: IRPlotAxisGuide,
  ctx: GuideContext,
  entries: ReadonlyArray<CartesianTickEntry>,
  geometry: Cartesian1DGeometry,
): Array<IRNode> => {
  const tickLabelStyle = axisTickLabelStyleOf(guide);
  if (tickLabelStyle === false) return [];

  const measure = ctx.textMeasurer;
  const { fontSize } = ctx;
  const tickLength = axisTickLengthOf(guide);
  const tickLabelGap = axisTickLabelGapOf(guide);
  const fixedRotate = fixedAxisTickLabelRotateOf(guide, geometry.tangent) ?? 0;
  const cornerLabels: Array<IRNode> = [];
  const layoutLabels: Array<IRNode> = [];

  for (const entry of entries) {
    if (shouldHideCrossingTickLabel(guide, entry.value)) continue;
    if (shouldHideEndpointTickLabel(guide, entry.projected, geometry.axisRange, tickLength)) continue;

    const point = geometry.pointAtScalar(entry.projected);
    const isCornerLabel = shouldUseCrossingCornerLabel(guide, entry.value);
    const position: Position = isCornerLabel
      ? (() => {
          const vector = crossingCornerVectorOf(axisCrossingTokenOf(guide)?.corner);
          const distance = tickLength + tickLabelGap + fontSize / 2;
          return [point[0] + vector[0] * distance, point[1] + vector[1] * distance];
        })()
      : (() => {
          const rotated = rotatedSizeOf(
            measure(guideTextMeasurementOf(entry.label, tickLabelStyle, fontSize)),
            fixedRotate,
          );
          const support =
            (Math.abs(geometry.normal[0]) * rotated.width + Math.abs(geometry.normal[1]) * rotated.height) / 2;
          const distance = tickLength + tickLabelGap + support;
          return [point[0] + geometry.normal[0] * distance, point[1] + geometry.normal[1] * distance];
        })();
    const node: IRNode = {
      type: 'node',
      position,
      text: entry.label,
      ...guideTextSourceProps(tickLabelStyle, fontSize),
    };

    if (isCornerLabel) cornerLabels.push(node);
    else layoutLabels.push(node);
  }

  return [
    ...layoutTickLabelNodes(guide, layoutLabels, {
      fontSize,
      textMeasurer: measure,
      mode: 'generic',
      axis: 'both',
      axisTangent: geometry.tangent,
      autoRotateNormal: geometry.normal,
    }),
    ...cornerLabels,
  ];
};

const buildCartesian1DTitleNode = (
  guide: IRPlotAxisGuide,
  ctx: GuideContext,
  labels: ReadonlyArray<IRNode>,
  geometry: Cartesian1DGeometry,
): IRNode | null => {
  const title = axisTitleOf(guide);
  if (title === null) return null;

  const measure = ctx.textMeasurer;
  const { fontSize, labelGap: configuredLabelGap } = ctx;
  const labelGap = configuredLabelGap ?? DEFAULT_AXIS_LABEL_GAP;
  const tickLength = axisTickLengthOf(guide);

  const lineTangent: Readonly<Vector2> =
    geometry.axisRange[1] >= geometry.axisRange[0] ? geometry.tangent : [-geometry.tangent[0], -geometry.tangent[1]];

  // 1D 轴省略或 auto 连续保持屏幕水平，不随角度跳变；旋转基于正立轴向，锚点与沿轴偏移跟随数据递增方向
  const rotate = axisTitleRotateOf(title, undefined, geometry.tangent);
  const titleStyle = axisTitleTextStyleOf(title, lineTangent);
  const titlePadding = title.padding ?? labelGap;
  const titleSize =
    title.text === undefined
      ? { width: 0, height: 0 }
      : rotatedSizeOf(measure(guideTextMeasurementOf(title.text, titleStyle, fontSize)), rotate ?? 0);

  let labelBand = 0;
  for (const node of labels) {
    const size = rotatedLabelSizeOf(node, fontSize, node.rotate ?? 0, measure);
    const position = nodePointOf(node);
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
  const position = shiftedAxisTitlePosition(basePosition, lineTangent, geometry.normal, title.shift);

  return {
    type: 'node',
    position,
    text: title.text,
    ...guideTextSourceProps(titleStyle, fontSize),
    ...(rotate !== undefined ? { rotate } : {}),
  };
};

type InputCartesianGridLowering = Readonly<{
  guide: IRPlotAxisGuide;
  plotArea: BoundsRect;
  isX: boolean;
  project: PositionScale;
  ticks: TickSet;
  context?: ProvenanceContext;
}>;

/** 由轴投影与最终绘图区生成网格，与标签和标题的布局无关 */
export const lowerCartesianGrid = (input: InputCartesianGridLowering): IRScope | null => {
  const { guide, plotArea, isX, project, ticks, context } = input;
  if (!guide.grid) return null;
  const grid = axisGridTokenOf(guide);
  const majorBandPosition = grid?.bandPosition;
  const majorCoordinates = calculateAxisGridCoordinates(project, ticks, grid, value =>
    gridCoordinateOf(project, value, majorBandPosition),
  );
  const segmentAt = (position: number): Segment =>
    isX
      ? [
          [position, plotArea.y],
          [position, plotArea.y + plotArea.height],
        ]
      : [
          [plotArea.x, position],
          [plotArea.x + plotArea.width, position],
        ];
  const gridSegments = majorCoordinates.map(segmentAt);
  const gridPath = segmentsToPath(gridSegments, { opacity: 0.15, ...axisGridStyleOf(grid) });

  const minorGrid = axisMinorGridTokenOf(grid);
  const minorBandPosition = minorGrid?.bandPosition ?? majorBandPosition;
  const minorTicks =
    minorGrid === undefined
      ? null
      : filterOverlappingGridCoordinates(
          calculateAxisGridCoordinates(project, ticks, minorGrid, value =>
            gridCoordinateOf(project, value, minorBandPosition),
          ),
          majorCoordinates,
        );
  const minorSegments = (minorTicks ?? []).map(segmentAt);
  const minorGridPath = segmentsToPath(minorSegments, { opacity: 0.08, ...axisGridStyleOf(minorGrid) });

  const gridChildren = [gridPath, minorGridPath].filter((path): path is IRPath => path !== null);
  if (!gridChildren.length) return null;
  return {
    type: 'scope',
    ...guideScopeProps(guide, 'grid', context),
    children: gridChildren,
    defaults: { path: { style: { stroke: 'currentColor' } } },
  };
};

/** 二维笛卡尔坐标轴：水平 / 垂直轴线 + 刻度 + 跨绘图区网格 */
export const lowerCartesianGuide = (
  guide: IRPlotAxisGuide,
  ctx: GuideContext,
  context: ProvenanceContext | undefined,
): LoweredGuide => {
  const measure = ctx.textMeasurer;

  const { plotArea, fontSize, labelGap: configuredLabelGap, xTicks, yTicks, projectX, projectY } = ctx;
  const labelGap = configuredLabelGap ?? DEFAULT_AXIS_LABEL_GAP;
  const left = plotArea.x;
  const right = plotArea.x + plotArea.width;
  const top = plotArea.y;
  const bottom = plotArea.y + plotArea.height;
  const tickLength = axisTickLengthOf(guide);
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
      ? projectY.coordinate(originValue) + (side === AxisCardinalSide.Top ? -offset : offset)
      : side === AxisCardinalSide.Top
        ? top - offset
        : bottom + offset;
  const axisX =
    originPlacement !== undefined && !isX
      ? projectX.coordinate(originValue) + (side === AxisCardinalSide.Left ? -offset : offset)
      : side === AxisCardinalSide.Right
        ? right + offset
        : left - offset;
  const tickDirection = side === AxisCardinalSide.Top || side === AxisCardinalSide.Left ? -1 : 1;
  const axisLineToken = axisLineTokenOf(guide);

  // ---- 轴层 ----
  const axisLine: Segment = (() => {
    const extent = axisLineToken?.extent;
    if (extent !== undefined && extent !== AxisLineExtentTarget.PlotArea) {
      const from = project.coordinate(extent.from);
      const to = project.coordinate(extent.to);

      return isX
        ? [
            [from, axisY],
            [to, axisY],
          ]
        : [
            [axisX, from],
            [axisX, to],
          ];
    }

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
  const axisLinePath = buildAxisLinePath(guide, axisLine);
  const tickPath =
    tickLineStyle === false
      ? null
      : segmentsToPath(
          visibleTickMarkEntries.map(entry => {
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
          }),
          tickLineStyle,
        );
  const tickShapeNodes = shapeTickEnabled
    ? axisTickShapeNodesOf(
        guide,
        visibleTickMarkEntries.map(entry => {
          const p = entry.projected;
          return isX
            ? { point: [p, axisY], normal: [0, tickDirection], tangent: axisTangent }
            : { point: [axisX, p], normal: [tickDirection, 0], tangent: axisTangent };
        }),
      )
    : [];

  const labels: Array<IRNode> = showLabels
    ? (() => {
        const cornerLabels: Array<IRNode> = [];
        const layoutLabels = tickEntries.flatMap((entry): Array<IRNode> => {
          if (shouldHideCrossingTickLabel(guide, entry.value)) return [];
          if (shouldHideEndpointTickLabel(guide, entry.projected, axisRange, tickLength)) return [];

          const p = entry.projected;
          const text = entry.label;
          const isCornerLabel = shouldUseCrossingCornerLabel(guide, entry.value);
          const position: Position = (() => {
            if (isCornerLabel) {
              const vector = crossingCornerVectorOf(axisCrossingTokenOf(guide)?.corner);
              const distance = tickLength + tickLabelGap + fontSize / 2;

              return isX
                ? [p + vector[0] * distance, axisY + vector[1] * distance]
                : [axisX + vector[0] * distance, p + vector[1] * distance];
            }

            return isX
              ? [
                  p,
                  axisY +
                    tickDirection *
                      (tickLength +
                        tickLabelGap +
                        measure(guideTextMeasurementOf(text, tickLabelStyle, fontSize)).height / 2),
                ]
              : [
                  axisX +
                    tickDirection *
                      (tickLength +
                        tickLabelGap +
                        measure(guideTextMeasurementOf(text, tickLabelStyle, fontSize)).width / 2),
                  p,
                ];
          })();
          const node: IRNode = { type: 'node', position, text, ...guideTextSourceProps(tickLabelStyle, fontSize) };
          if (isCornerLabel) {
            cornerLabels.push(node);
            return [];
          }

          return [node];
        });

        return [
          ...layoutTickLabelNodes(guide, layoutLabels, {
            fontSize,
            textMeasurer: measure,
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

  const titleNode = ((): IRNode | null => {
    const title = axisTitleOf(guide);
    if (title === null) return null;

    const rotate = axisTitleRotateOf(title, isX ? undefined : cartesianYAxisTitleRotateOf(side), uprightAxisTangent);
    const titleStyle = axisTitleTextStyleOf(title, axisTangent);
    const titlePadding = title.padding ?? labelGap;
    const titleSize =
      title.text === undefined
        ? { width: 0, height: 0 }
        : rotatedSizeOf(measure(guideTextMeasurementOf(title.text, titleStyle, fontSize)), rotate ?? 0);
    const labelBand = Math.max(
      0,
      ...labels.map(node => {
        const size = rotatedLabelSizeOf(node, fontSize, node.rotate ?? 0, measure);
        const position = nodePointOf(node);
        return isX ? Math.abs(position[1] - axisY) + size.height / 2 : Math.abs(position[0] - axisX) + size.width / 2;
      }),
    );
    const labelOffset = Math.max(tickLength, labelBand) + titlePadding + (isX ? titleSize.height : titleSize.width) / 2;
    const placementRatio = axisTitlePlacementRatioOf(title.placement);
    const baseX = axisLine[0][0] + (axisLine[1][0] - axisLine[0][0]) * placementRatio;
    const baseY = axisLine[0][1] + (axisLine[1][1] - axisLine[0][1]) * placementRatio;
    const axisNormal: Vector2 = isX ? [0, tickDirection] : [tickDirection, 0];
    const basePosition: Position = isX
      ? [baseX, baseY + tickDirection * labelOffset]
      : [baseX + tickDirection * labelOffset, baseY];
    const position = shiftedAxisTitlePosition(basePosition, axisTangent, axisNormal, title.shift);

    return {
      type: 'node',
      position,
      text: title.text,
      ...guideTextSourceProps(titleStyle, fontSize),
      ...(rotate !== undefined ? { rotate } : {}),
    };
  })();

  const axisChildren: Array<IRPath | IRNode> = [
    ...[axisLinePath, tickPath].filter((path): path is IRPath => path !== null),
    ...tickShapeNodes,
    ...labels,
  ];
  if (titleNode) axisChildren.push(titleNode);
  const axisLayer = buildAxisLayerScope(guide, axisChildren, context);

  const gridLayer = lowerCartesianGrid({ guide, plotArea, isX, project, ticks, context });
  return { gridLayer, axisLayer };
};

/** 一维笛卡尔任意方向直线轴下沉；无二维绘图区，不产出网格 */
export const lowerCartesian1DGuide = (
  guide: IRPlotAxisGuide,
  ctx: GuideContext,
  frame: Cartesian1DCoordinateFrame,
  context: ProvenanceContext | undefined,
): LoweredGuide => {
  const scale = frame.primary;
  const { sideSign, offset } = cartesian1DPlacementOf(guide);

  const tangent = unitDirectionOf(frame.angle);
  const normal = rightHandNormalOf(tangent, sideSign);
  const shiftedOrigin: Position = [frame.origin[0] + normal[0] * offset, frame.origin[1] + normal[1] * offset];
  const pointAtScalar = (scalar: number): Position => [
    shiftedOrigin[0] + tangent[0] * scalar,
    shiftedOrigin[1] + tangent[1] * scalar,
  ];

  const axisLineToken = axisLineTokenOf(guide);
  const extent = axisLineToken?.extent;
  const [rangeStart, rangeEnd] = scale.range();
  const axisRange: readonly [number, number] =
    extent !== undefined && extent !== AxisLineExtentTarget.PlotArea
      ? [scale.coordinate(extent.from), scale.coordinate(extent.to)]
      : [rangeStart, rangeEnd];
  const geometry: Cartesian1DGeometry = { tangent, normal, shiftedOrigin, axisRange, pointAtScalar };

  const tickLength = axisTickLengthOf(guide);
  const tickLineStyle = axisTickLineStyleOf(guide);
  const shapeTickEnabled = hasAxisTickShape(guide);
  const showLabels = axisTickLabelStyleOf(guide) !== false;
  const needTickEntries = tickLineStyle !== false || shapeTickEnabled || showLabels;
  const tickEntries: Array<CartesianTickEntry> = needTickEntries
    ? ctx.xTicks.values.map((value, index) => ({
        value,
        label: ctx.xTicks.labels[index],
        projected: scale.coordinate(value),
      }))
    : [];
  const visibleTickMarkEntries =
    tickLineStyle !== false || shapeTickEnabled
      ? collectVisibleTickMarkEntries(guide, tickEntries, axisRange, tickLength)
      : [];

  const axisLinePath = buildAxisLinePath(guide, [pointAtScalar(axisRange[0]), pointAtScalar(axisRange[1])]);
  const tickPath =
    tickLineStyle === false
      ? null
      : segmentsToPath(
          visibleTickMarkEntries.map(entry => {
            const point = pointAtScalar(entry.projected);
            return [point, [point[0] + normal[0] * tickLength, point[1] + normal[1] * tickLength]];
          }),
          tickLineStyle,
        );
  const tickShapeNodes = shapeTickEnabled
    ? axisTickShapeNodesOf(
        guide,
        visibleTickMarkEntries.map(entry => ({
          point: pointAtScalar(entry.projected),
          normal,
          tangent,
        })),
      )
    : [];

  const labels = buildCartesian1DTickLabels(guide, ctx, tickEntries, geometry);
  const titleNode = buildCartesian1DTitleNode(guide, ctx, labels, geometry);

  const axisChildren: Array<IRPath | IRNode> = [
    ...[axisLinePath, tickPath].filter((path): path is IRPath => path !== null),
    ...tickShapeNodes,
    ...labels,
  ];
  if (titleNode) axisChildren.push(titleNode);

  return { gridLayer: null, axisLayer: buildAxisLayerScope(guide, axisChildren, context) };
};
