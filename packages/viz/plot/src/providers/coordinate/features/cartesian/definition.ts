import type { IRScope } from '@retikz/core';
import type { BoundsInsets, BoundsRect, NumericRange, Position } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  CellGeometry,
  CoordinateAxisLoweringContext,
  CoordinateDefinition,
  CoordinateFrame,
  CoordinateGridLoweringContext,
  DimensionRole,
  PositionScale,
} from '../../../../contract';
import { PositionScaleContinuity, requireCellInterval } from '../../../../contract';
import type {
  Cartesian1DDirection,
  IRPlotAxisGuide,
  IRPlotCartesian1DCoordinate,
  IRPlotCoordinate,
  IRPlotScaleOperation,
} from '../../../../schemas';
import {
  AxisPlacementKind,
  AxisTickLabelOrientation,
  BuiltinPlotCoordinate,
  Cartesian1DDirectionKeyword,
  Cartesian1DSchema,
  Cartesian2DSchema,
} from '../../../../schemas';
import { buildGuideTextMeasurement, calculateRotatedBoxSize, calculateUnitDirection } from '../../../../shared';
import type { AxisGridTickResolvers } from '../../_shared';
import { addMarginReserve, assertUniqueAxisPlacement, createEmptyTicks } from '../../_shared';
import { lowerCartesian1DAxis, lowerCartesianAxis, lowerCartesianGrid } from './axis';
import { calculateAxisTextOverflow, calculateGuideOverflow } from './guide-bounds';
import { layoutPlotArea, rectFromInsets } from './layout';
import type {
  Cartesian1DCoordinateFrame,
  Cartesian1DGuideContext,
  CartesianCoordinateFrame,
  CartesianGuideContext,
} from './types';

const EMPTY_TICKS = createEmptyTicks();

/** 缓存最近一次 `lowerAxis` 下沉时确定的可见刻度标签集，供同轮 `refineAxisReserve` 直接复用 */
const cartesian2DTickLabelsCache = new WeakMap<
  NonNullable<CoordinateFrame['lowerAxis']>,
  Readonly<{ guides: ReadonlyArray<IRPlotAxisGuide>; tickLabelsByGuide: Array<ReadonlySet<string>> }>
>();

/** tick label 视觉外延反馈到 plotArea 的最大收敛轮数 */
const MAX_GUIDE_LAYOUT_PASSES = 3;

/** 一维居中内接坐标轴文本外延反馈的最大收敛轮数 */
const MAX_1D_GUIDE_LAYOUT_PASSES = 6;

type Cartesian2DCoordinate = Extract<IRPlotCoordinate, { type: typeof BuiltinPlotCoordinate.Cartesian2D }>;

/** 将一维笛卡尔方向关键字或数值度数解析为屏幕顺时针角度（度） */
const resolveCartesian1DDirection = (direction: Cartesian1DDirection | undefined): number => {
  if (direction === undefined || direction === Cartesian1DDirectionKeyword.Horizontal) return 0;
  if (direction === Cartesian1DDirectionKeyword.Vertical) return -90;

  return direction;
};

/** 解析一维轴刻度标签初始预留使用的固定旋转角度（度） */
const initialTickLabelRotateOf = (guide: IRPlotAxisGuide, axisAngle: number): number => {
  if (guide.tickLabels === undefined || guide.tickLabels === false) return 0;
  if (guide.tickLabels.rotate !== undefined) return guide.tickLabels.rotate;
  switch (guide.tickLabels.orientation) {
    case AxisTickLabelOrientation.Horizontal:
      return 0;
    case AxisTickLabelOrientation.Vertical:
      return -90;
    case AxisTickLabelOrientation.Axis:
      return axisAngle;
    default:
      return 0;
  }
};

/** 连续数值 scale（含自定义连续位置比例尺）显式声明数值二元 range 时，保留调用方 range 不被 plotArea 覆盖 */
const hasExplicitContinuousRange = (def: IRPlotScaleOperation, continuity: PositionScaleContinuity): boolean =>
  continuity === PositionScaleContinuity.Continuous &&
  'range' in def &&
  Array.isArray(def.range) &&
  def.range.length === 2 &&
  def.range.every(value => typeof value === 'number' && Number.isFinite(value));

type CartesianFrameOptions = Readonly<{
  tickResolvers?: AxisGridTickResolvers;
  layoutRanges?: Readonly<{ x: NumericRange; y: NumericRange }>;
}>;

const cartesianGuideFrameOf = (
  primary: PositionScale,
  secondary: PositionScale,
  layoutRanges: Readonly<{ x: NumericRange; y: NumericRange }> | undefined,
  guideRoleRangeOverrides: Partial<Record<DimensionRole, NumericRange>> | undefined,
): BoundsRect => {
  const [x0, x1] =
    guideRoleRangeOverrides === undefined
      ? primary.range()
      : (guideRoleRangeOverrides.x ?? layoutRanges?.x ?? primary.range());
  const [y0, y1] =
    guideRoleRangeOverrides === undefined
      ? secondary.range()
      : (guideRoleRangeOverrides.y ?? layoutRanges?.y ?? secondary.range());
  return {
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    width: Math.abs(x1 - x0),
    height: Math.abs(y1 - y0),
  };
};

/** 创建具备点投影与轴对齐矩形单元投影能力的二维笛卡尔运行时坐标帧 */
export const createCartesianCoordinate = (
  primary: PositionScale,
  secondary: PositionScale,
  options?: CartesianFrameOptions,
): CartesianCoordinateFrame => {
  const tickResolvers = options?.tickResolvers;
  const layoutRanges = options?.layoutRanges;
  const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
    const x = primary.coordinate(values[0]);
    const y = secondary.coordinate(values[1]);
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
  };

  const projectMappedRoles = (values: ReadonlyArray<number>): Position | null => {
    const x = values[0];
    const y = values[1];
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
  };

  const project = (primaryValue: unknown, secondaryValue: unknown): Position | null => {
    const mapped = mapRoles([primaryValue, secondaryValue]);
    return mapped === null ? null : projectMappedRoles(mapped);
  };

  return {
    type: BuiltinPlotCoordinate.Cartesian2D,
    roles: ['x', 'y'],
    primary,
    secondary,
    roleScales: { x: primary, y: secondary },
    project,
    projectRoles: values => project(values[0], values[1]),
    mapRoles,
    projectMappedRoles,
    supportsClosedPath: true,
    projectSegment: (from, to) => {
      const start = projectMappedRoles(from);
      const end = projectMappedRoles(to);
      return start && end ? [start, end] : null;
    },
    tangentAt: role => (role === 'x' ? [1, 0] : role === 'y' ? [0, 1] : null),
    placementBoundary: {
      isCyclic: () => false,
      unitNormal: role => (role === 'x' ? [1, 0] : role === 'y' ? [0, 1] : null),
      glyphExtentInRoleUnits: (role, _mappedRoles, screenExtent) =>
        role === 'x' || role === 'y' ? screenExtent : null,
    },
    projectCell: (cell, cellOptions) => {
      const [px0, px1] = requireCellInterval(cell, 'x');
      const [sy0, sy1] = requireCellInterval(cell, 'y');

      const geometry: CellGeometry = {
        position: [(px0 + px1) / 2, (sy0 + sy1) / 2],
        shape: 'rectangle',
        minimumSize: { width: Math.abs(px1 - px0), height: Math.abs(sy1 - sy0) },
      };
      if (cellOptions?.cornerRadius !== undefined) geometry.cornerRadius = cellOptions.cornerRadius;
      return geometry;
    },
    ...(tickResolvers === undefined
      ? {}
      : (() => {
          const lowerAxis: NonNullable<CoordinateFrame['lowerAxis']> = ({
            guides,
            fontSize,
            labelGap,
            textMeasurer,
            axisTicksByRole,
            guideRoleRangeOverrides,
            provenance,
          }: CoordinateAxisLoweringContext): Array<IRScope | null> => {
            assertUniqueAxisPlacement(guides);
            const guideFrame = cartesianGuideFrameOf(primary, secondary, layoutRanges, guideRoleRangeOverrides);
            const tickLabelsByGuide: Array<ReadonlySet<string>> = [];
            const layers = guides.map(guide => {
              if (guide.dimension !== 'x' && guide.dimension !== 'y') {
                tickLabelsByGuide.push(new Set<string>());
                return null;
              }
              const isX = guide.dimension === 'x';
              const scale = isX ? primary : secondary;
              const collected = isX ? axisTicksByRole?.x : axisTicksByRole?.y;
              const candidateTicks =
                collected ?? tickResolvers.resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
              const visibleTicks = tickResolvers.sampleVisibleGuideTicks(candidateTicks, guide.ticks, value =>
                scale.coordinate(value),
              );
              tickLabelsByGuide.push(
                guide.placement?.kind === AxisPlacementKind.Origin ? new Set<string>() : new Set(visibleTicks.labels),
              );
              const guideContext: CartesianGuideContext = {
                textMeasurer,
                plotArea: guideFrame,
                projectX: primary,
                projectY: secondary,
                xTicks: isX ? visibleTicks : EMPTY_TICKS,
                yTicks: isX ? EMPTY_TICKS : visibleTicks,
                fontSize,
                labelGap,
                tickResolvers,
              };
              return lowerCartesianAxis(guide, guideContext, provenance);
            });
            cartesian2DTickLabelsCache.set(lowerAxis, { guides, tickLabelsByGuide });
            return layers;
          };

          return {
            lowerAxis,
            lowerGrid: ({
              guides,
              axisTicksByRole,
              guideRoleRangeOverrides,
              provenance,
            }: CoordinateGridLoweringContext): Array<IRScope> => {
              assertUniqueAxisPlacement(guides);
              const guideFrame = cartesianGuideFrameOf(primary, secondary, layoutRanges, guideRoleRangeOverrides);
              const layers: Array<IRScope> = [];
              for (const guide of guides) {
                if (!guide.grid) continue;
                if (guide.dimension !== 'x' && guide.dimension !== 'y') continue;
                const isX = guide.dimension === 'x';
                const scale = isX ? primary : secondary;
                const collected = isX ? axisTicksByRole?.x : axisTicksByRole?.y;
                const candidateTicks =
                  collected ?? tickResolvers.resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
                const visibleTicks = tickResolvers.sampleVisibleGuideTicks(candidateTicks, guide.ticks, value =>
                  scale.coordinate(value),
                );
                const layer = lowerCartesianGrid({
                  guide,
                  plotArea: guideFrame,
                  isX,
                  project: scale,
                  ticks: visibleTicks,
                  tickResolvers,
                  context: provenance,
                });
                if (layer !== null) layers.push(layer);
              }
              return layers;
            },
          };
        })()),
  };
};

type Cartesian1DFrameOptions = Readonly<{
  tickResolvers?: AxisGridTickResolvers;
  layoutRange?: NumericRange;
}>;

/** 创建一维笛卡尔运行时坐标帧（无二维面积单元语义，不提供 `projectCell`） */
export const createCartesian1DCoordinate = (
  scale: PositionScale,
  angle: number,
  origin: Position,
  options?: Cartesian1DFrameOptions,
): Cartesian1DCoordinateFrame => {
  const tickResolvers = options?.tickResolvers;
  const layoutRange = options?.layoutRange;
  const [directionX, directionY] = calculateUnitDirection(angle);

  const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
    const position = scale.coordinate(values[0]);
    return Number.isFinite(position) ? [position] : null;
  };

  const projectMappedRoles = (values: ReadonlyArray<number>): Position | null => {
    const position = values[0];
    if (!Number.isFinite(position)) return null;
    return [origin[0] + directionX * position, origin[1] + directionY * position];
  };

  const projectRoles = (values: ReadonlyArray<unknown>): Position | null => {
    const mapped = mapRoles(values);
    return mapped === null ? null : projectMappedRoles(mapped);
  };

  return {
    type: BuiltinPlotCoordinate.Cartesian1D,
    supportsPlotArea: false,
    roles: ['x'],
    angle,
    origin: [origin[0], origin[1]],
    primary: scale,
    roleScales: { x: scale },
    project: primaryValue => projectRoles([primaryValue]),
    projectRoles,
    mapRoles,
    projectMappedRoles,
    projectSegment: (from, to) => {
      const start = projectMappedRoles(from);
      const end = projectMappedRoles(to);
      return start && end ? [start, end] : null;
    },
    tangentAt: role => (role !== 'x' ? null : [directionX, directionY]),
    placementBoundary: {
      isCyclic: () => false,
      unitNormal: role => (role !== 'x' ? null : [directionX, directionY]),
      glyphExtentInRoleUnits: (role, _mappedRoles, screenExtent) => (role === 'x' ? screenExtent : null),
    },
    ...(tickResolvers === undefined
      ? {}
      : {
          lowerAxis: ({
            guides,
            fontSize,
            labelGap,
            textMeasurer,
            axisTicksByRole,
            guideRoleRangeOverrides,
            provenance,
          }: CoordinateAxisLoweringContext): Array<IRScope | null> => {
            assertUniqueAxisPlacement(guides);
            const activeRange = scale.range();
            const guideRange =
              guideRoleRangeOverrides === undefined
                ? activeRange
                : (guideRoleRangeOverrides.x ?? layoutRange ?? activeRange);
            const guideScale: PositionScale =
              guideRange[0] === activeRange[0] && guideRange[1] === activeRange[1]
                ? scale
                : { ...scale, range: () => [guideRange[0], guideRange[1]] };
            const guideFrame = createCartesian1DCoordinate(guideScale, angle, origin);
            return guides.map(guide => {
              if (guide.dimension !== 'x') return null;
              const candidateTicks =
                axisTicksByRole?.x ??
                tickResolvers.resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
              const visibleTicks = tickResolvers.sampleVisibleGuideTicks(candidateTicks, guide.ticks, value =>
                scale.coordinate(value),
              );
              const guideContext: Cartesian1DGuideContext = {
                textMeasurer,
                xTicks: visibleTicks,
                fontSize,
                labelGap,
              };
              return lowerCartesian1DAxis(guide, guideContext, guideFrame, provenance);
            });
          },
        }),
    lowerGrid: () => [],
  };
};

const cartesian2DCoordinateDefinition: CoordinateDefinition<Cartesian2DCoordinate> = {
  type: BuiltinPlotCoordinate.Cartesian2D,
  domainPadding: { roles: ['x', 'y'] },
  schema: Cartesian2DSchema,
  roles: ['x', 'y'],
  maxAxisReservePasses: MAX_GUIDE_LAYOUT_PASSES,
  refineAxisReserve: (_coordinate, context) => {
    const cached =
      context.frame.lowerAxis === undefined ? undefined : cartesian2DTickLabelsCache.get(context.frame.lowerAxis);
    const tickLabelsByGuide =
      cached !== undefined && cached.guides === context.guides
        ? cached.tickLabelsByGuide
        : (() => {
            const xScale = context.frame.roleScales?.x;
            const yScale = context.frame.roleScales?.y;
            return context.guides.map(guide => {
              if (guide.placement?.kind === AxisPlacementKind.Origin) return new Set<string>();
              const isX = guide.dimension === 'x';
              const scale = isX ? xScale : yScale;
              if (scale === undefined) return new Set<string>();
              const collected = isX ? context.axisTicksByRole?.x : context.axisTicksByRole?.y;
              const candidateTicks =
                collected ?? context.resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
              const visibleTicks = context.sampleVisibleGuideTicks(candidateTicks, guide.ticks, value =>
                scale.coordinate(value),
              );
              return new Set(visibleTicks.labels);
            });
          })();
    const overflow = calculateGuideOverflow(context.axisLayers, tickLabelsByGuide, context);
    return Object.values(overflow).every(value => value <= 1e-6) ? null : { delta: overflow };
  },
  resolve: (coordinate, ctx) => {
    const xValues = ctx.collectPositionValues('x', { axis: 'primary' });
    const yValues = ctx.collectPositionValues('y', { axis: 'secondary', includeBaseline: true });
    const xScaleDef = ctx.resolveScaleForRole('x', coordinate.x, xValues);
    const yScaleDef = ctx.resolveScaleForRole('y', coordinate.y, yValues);
    const xContinuity = ctx.resolvePositionScaleContinuity(xScaleDef);
    const yContinuity = ctx.resolvePositionScaleContinuity(yScaleDef);
    const xHasExplicitRange = hasExplicitContinuousRange(xScaleDef, xContinuity);
    const yHasExplicitRange = hasExplicitContinuousRange(yScaleDef, yContinuity);
    ctx.assertBaselineScaleCompatible(yScaleDef.type, ctx.marks);

    const xScale = ctx.buildPositionScale(xScaleDef, xValues, [0, ctx.width]);
    const yScale = ctx.buildPositionScale(yScaleDef, yValues, [ctx.height, 0]);

    assertUniqueAxisPlacement(ctx.axisGuides);
    const collectedXTicks = ctx.collectAxisTicks('x');
    const collectedYTicks = ctx.collectAxisTicks('y');
    const layoutTicksByGuide =
      ctx.plotAreaOverride === undefined
        ? ctx.axisGuides.map(guide => {
            const scale = guide.dimension === 'x' ? xScale : yScale;
            const collected = guide.dimension === 'x' ? collectedXTicks : collectedYTicks;
            const candidate = collected ?? ctx.resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
            return ctx.sampleVisibleGuideTicks(candidate, guide.ticks, value => scale.coordinate(value));
          })
        : undefined;

    const plotArea =
      ctx.plotAreaOverride ??
      layoutPlotArea({
        size: { width: ctx.width, height: ctx.height },
        axes: ctx.axisGuides.map((guide, index) => ({
          guide,
          ticks: layoutTicksByGuide?.[index] ?? EMPTY_TICKS,
        })),
        text: { fontSize: ctx.fontSize, measure: ctx.textMeasurer },
        reserve: addMarginReserve(ctx.legendReserve, addMarginReserve(ctx.layoutReserve, ctx.guideReserve)),
        margin: ctx.margin,
      }).plotArea;

    if (!xHasExplicitRange) xScale.setRange([plotArea.x, plotArea.x + plotArea.width]);
    if (!yHasExplicitRange) yScale.setRange([plotArea.y + plotArea.height, plotArea.y]);
    const layoutRanges = { x: xScale.range(), y: yScale.range() } as const;
    const xRangeOverride = ctx.roleRangeOverrides?.x;
    const yRangeOverride = ctx.roleRangeOverrides?.y;
    if (xRangeOverride !== undefined) xScale.setRange([xRangeOverride[0], xRangeOverride[1]]);
    if (yRangeOverride !== undefined) yScale.setRange([yRangeOverride[0], yRangeOverride[1]]);

    const frame = createCartesianCoordinate(xScale, yScale, {
      tickResolvers: {
        resolveGuideTicks: ctx.resolveGuideTicks,
        sampleVisibleGuideTicks: ctx.sampleVisibleGuideTicks,
      },
      layoutRanges,
    });

    return { frame, plotArea };
  },
};

const cartesian1DCoordinateDefinition: CoordinateDefinition<IRPlotCartesian1DCoordinate> = {
  type: BuiltinPlotCoordinate.Cartesian1D,
  schema: Cartesian1DSchema,
  roles: ['x'],
  domainPadding: { roles: ['x'] },
  maxAxisReservePasses: MAX_1D_GUIDE_LAYOUT_PASSES,
  refineAxisReserve: (coordinate, context) => {
    const overflow = calculateAxisTextOverflow(context.axisLayers, context);
    if (Object.values(overflow).every(value => value <= 1e-6)) return null;

    const angle = resolveCartesian1DDirection(coordinate.direction);
    const [directionX, directionY] = calculateUnitDirection(angle);
    const absX = Math.abs(directionX);
    const absY = Math.abs(directionY);
    const halfAlongX = absX > 1e-12 ? context.plotArea.width / (2 * absX) : Number.POSITIVE_INFINITY;
    const halfAlongY = absY > 1e-12 ? context.plotArea.height / (2 * absY) : Number.POSITIVE_INFINITY;
    const isXLimiting = halfAlongX <= halfAlongY + 1e-9;
    const isYLimiting = halfAlongY <= halfAlongX + 1e-9;
    const scaleFactor = (side: keyof BoundsInsets, limiting: boolean): number => {
      if (!limiting) return 2;
      return context.pass > 0 &&
        context.previousOverflow[side] > 1e-6 &&
        overflow[side] > context.previousOverflow[side] * 0.25
        ? 2
        : 1;
    };
    return {
      delta: {
        top: overflow.top * scaleFactor('top', isYLimiting),
        right: overflow.right * scaleFactor('right', isXLimiting),
        bottom: overflow.bottom * scaleFactor('bottom', isYLimiting),
        left: overflow.left * scaleFactor('left', isXLimiting),
      },
      overflow,
    };
  },
  resolve: (coordinate, ctx) => {
    const angle = resolveCartesian1DDirection(coordinate.direction);
    const [directionX, directionY] = calculateUnitDirection(angle);
    const absX = Math.abs(directionX);
    const absY = Math.abs(directionY);
    const values = ctx.collectPositionValues('x', { axis: 'primary' });
    const scaleDef = ctx.resolveScaleForRole('x', coordinate.x, values);
    const hasExplicitRange =
      'range' in scaleDef &&
      Array.isArray(scaleDef.range) &&
      scaleDef.range.length === 2 &&
      scaleDef.range.every(value => typeof value === 'number') &&
      ctx.resolvePositionScaleContinuity(scaleDef) === PositionScaleContinuity.Continuous;

    assertUniqueAxisPlacement(ctx.axisGuides);
    const baseInsets = addMarginReserve(ctx.margin, addMarginReserve(ctx.legendReserve, ctx.layoutReserve));

    const provisionalSpan = Math.max(ctx.width, ctx.height);
    const scale = ctx.buildPositionScale(scaleDef, values, [0, provisionalSpan]);
    const collectedTicks = ctx.collectAxisTicks('x');
    const candidateTicksByGuide = ctx.axisGuides.map(
      guide => collectedTicks ?? ctx.resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined),
    );

    // 初始端标签沿轴预留：按标签最终固定旋转角后的包围盒及比例尺实际首尾方向计算，在收敛前即响应宿主文本测量宽度且避免旋转标签误触发溢出
    let initialReserve: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };
    if (ctx.plotAreaOverride === undefined) {
      const [provisionalStart, provisionalEnd] = scale.range();
      const rangeSign = provisionalEnd >= provisionalStart ? 1 : -1;
      const effectiveDirectionX = directionX * rangeSign;
      const effectiveDirectionY = directionY * rangeSign;
      let initialLeft = 0;
      let initialRight = 0;
      let initialTop = 0;
      let initialBottom = 0;

      ctx.axisGuides.forEach((guide, index) => {
        if (guide.tickLabels === false) return;
        const labels = candidateTicksByGuide[index].labels;
        if (labels.length === 0) return;

        const style = guide.tickLabels || {};
        const labelRotate = initialTickLabelRotateOf(guide, angle);
        const first = calculateRotatedBoxSize(
          ctx.textMeasurer(buildGuideTextMeasurement(labels[0], style, ctx.fontSize)),
          labelRotate,
        );
        const last = calculateRotatedBoxSize(
          ctx.textMeasurer(buildGuideTextMeasurement(labels[labels.length - 1], style, ctx.fontSize)),
          labelRotate,
        );
        if (absX > 1e-6) {
          const leftHalf = (effectiveDirectionX >= 0 ? first.width : last.width) / 2;
          const rightHalf = (effectiveDirectionX >= 0 ? last.width : first.width) / 2;
          if (leftHalf > initialLeft) initialLeft = leftHalf;
          if (rightHalf > initialRight) initialRight = rightHalf;
        }
        if (absY > 1e-6) {
          const topHalf = (effectiveDirectionY >= 0 ? first.height : last.height) / 2;
          const bottomHalf = (effectiveDirectionY >= 0 ? last.height : first.height) / 2;
          if (topHalf > initialTop) initialTop = topHalf;
          if (bottomHalf > initialBottom) initialBottom = bottomHalf;
        }
      });

      initialReserve = { top: initialTop, right: initialRight, bottom: initialBottom, left: initialLeft };
    }

    const effectiveGuideReserve = addMarginReserve(initialReserve, ctx.guideReserve);
    const plotArea =
      ctx.plotAreaOverride ??
      rectFromInsets(ctx.width, ctx.height, addMarginReserve(baseInsets, effectiveGuideReserve));

    const centerX = plotArea.x + plotArea.width / 2;
    const centerY = plotArea.y + plotArea.height / 2;
    const halfAlongX = absX > 1e-12 ? plotArea.width / (2 * absX) : Number.POSITIVE_INFINITY;
    const halfAlongY = absY > 1e-12 ? plotArea.height / (2 * absY) : Number.POSITIVE_INFINITY;
    const halfLength = Math.min(halfAlongX, halfAlongY);
    const origin: Position = [centerX - directionX * halfLength, centerY - directionY * halfLength];

    if (!hasExplicitRange) scale.setRange([0, 2 * halfLength]);
    const layoutRange = scale.range();
    const rangeOverride = ctx.roleRangeOverrides?.x;
    if (rangeOverride !== undefined) scale.setRange([rangeOverride[0], rangeOverride[1]]);

    const frame = createCartesian1DCoordinate(scale, angle, origin, {
      tickResolvers: {
        resolveGuideTicks: ctx.resolveGuideTicks,
        sampleVisibleGuideTicks: ctx.sampleVisibleGuideTicks,
      },
      layoutRange,
    });

    return { frame, plotArea };
  },
};

/** 笛卡尔内置坐标系 definitions */
export const CARTESIAN_COORDINATES: ReadonlyArray<AnyCoordinateDefinition> = [
  cartesian2DCoordinateDefinition,
  cartesian1DCoordinateDefinition,
] as ReadonlyArray<AnyCoordinateDefinition>;
