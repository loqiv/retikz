import type { IRChild, IRNode, IRPaintValue, IRPathBase, IRScope } from '@retikz/core';
import type { ScaleDefinition } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect, NumericRange, Vector2 } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  AnyPositionAdjustmentDefinition,
  CellGeometry,
  CoordinateFrame,
  MarkChannels,
  PositionScalePolicy,
} from '../../contract';
import { PositionScaleContinuity, readCoordinateScaleNames } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { AnyMarkDefinition } from '../../providers';
import type { CoordinateProjectionBinding, MarkDataView, MarkPaddingContext } from '../../resolve';
import {
  isAxisGuide,
  orientNumericRange,
  requireCoordinateDefinition,
  resolveMarkOperation,
  resolvePositionScaleContinuity,
} from '../../resolve';
import type {
  IRPlot,
  IRPlotAreaDefaults,
  IRPlotAxisGuide,
  IRPlotCoordinateOperation,
  IRPlotGuide,
  IRPlotScaleOperation,
  PlotMark,
} from '../../schemas';
import type { DimensionRole } from '../../shared';
import { isDimensionRole } from '../../shared';
import { PlotLayerZIndex } from '../layer';
import { buildCellGeometryNode } from '../mark';
import { calculateMarkPlacementRangeOverrides } from '../placement';

/** 各坐标作用域按角色聚合的 placement containment 范围映射 */
export type ScopedPlacementRanges = ReadonlyMap<string, Partial<Record<DimensionRole, NumericRange>>>;

/** 下沉阶段保留的结构化作用域视图，供无独立 datum Node 的图元执行上下文锚点定位 */
export type PlotStructuralScope = Readonly<{
  /** 该作用域对应图元的实际数据视图 */
  markDataView: MarkDataView;
  /** 该作用域对应的运行时坐标帧 */
  frame: CoordinateFrame;
  /** 该作用域对应的独立投影校验与伴生通道绑定 */
  projection?: CoordinateProjectionBinding;
  /** 该作用域下沉到根坐标系的平移偏移 */
  offset: Vector2;
  /** 该作用域已解析的图元通道（供区间定位复用伴生投影通道解析结果） */
  channels?: MarkChannels;
  /** 该作用域携带的布局上下文元数据 */
  scopeContext?: JsonObject;
  /** 对于带 series 编码的已绘制 path 图层，记录实际下沉产出的系列集合，过滤未绘出的单点系列 */
  renderedSeries?: ReadonlySet<string | number>;
}>;

const mergeContextMeta = (meta: JsonObject | undefined, context: JsonObject): JsonObject => ({
  ...(meta ?? {}),
  ...context,
});

const areRangesEqual = (left: NumericRange, right: NumericRange): boolean =>
  Math.abs(left[0] - right[0]) <= 1e-6 && Math.abs(left[1] - right[1]) <= 1e-6;

const plotAreaGeometryOf = (plotArea: BoundsRect, frame: CoordinateFrame | undefined): CellGeometry =>
  frame?.plotAreaGeometry ?? {
    position: [plotArea.x + plotArea.width / 2, plotArea.y + plotArea.height / 2],
    shape: 'rectangle',
    minimumSize: { width: plotArea.width, height: plotArea.height },
  };

const isIRScope = (child: IRChild): child is IRScope => !('namespace' in child) && child.type === 'scope';
const isIRNode = (child: IRChild): child is IRNode => !('namespace' in child) && child.type === 'node';
const isIRPath = (child: IRChild): child is IRPathBase => !('namespace' in child) && child.type === 'path';

/** 为指定 scope 启用 axis grid */
const withEnabledAxisGrid = (guide: IRPlotAxisGuide, coordinateView: string | undefined): IRPlotAxisGuide => ({
  ...guide,
  ...(coordinateView !== undefined ? { coordinateView } : {}),
  grid: guide.grid === undefined || guide.grid === false ? true : guide.grid,
});

/** 统一收集投放到目标作用域或分面面板的网格引导列表及其显式开启集合 */
export const collectDispatchedGridGuides = (
  guides: ReadonlyArray<IRPlotGuide>,
  {
    targets,
    coordinateViewFor,
    isExplicit,
  }: Readonly<{
    targets: (guide: IRPlotAxisGuide) => boolean;
    coordinateViewFor?: (guide: IRPlotAxisGuide) => string | undefined;
    isExplicit?: (guide: IRPlotAxisGuide) => boolean;
  }>,
): Readonly<{
  gridGuides: Array<IRPlotAxisGuide>;
  explicitDispatchedGridGuides: Set<IRPlotAxisGuide>;
}> => {
  const gridGuides: Array<IRPlotAxisGuide> = [];
  const explicitDispatchedGridGuides = new Set<IRPlotAxisGuide>();
  for (const guide of guides) {
    if (!isAxisGuide(guide) || !targets(guide)) continue;
    const dispatched = withEnabledAxisGrid(guide, coordinateViewFor?.(guide));
    gridGuides.push(dispatched);
    if (isExplicit?.(guide) === true) explicitDispatchedGridGuides.add(dispatched);
  }
  return { gridGuides, explicitDispatchedGridGuides };
};

/** 对单个图元执行 placement containment 范围收集、显式连续范围兼容性校验与同作用域交集归并 */
export const collectMarkPlacementRangesInto = (
  targetRanges: Partial<Record<DimensionRole, NumericRange>>,
  view: MarkDataView,
  context: Readonly<{
    plot: IRPlot;
    coordinate: IRPlotCoordinateOperation | undefined;
    scopeId: string;
    frame: CoordinateFrame;
    dimensions: { width: number; height: number };
    boundaryRanges: Partial<Record<DimensionRole, NumericRange>> | undefined;
    markPadding: MarkPaddingContext | undefined;
    markRegistry: Readonly<Record<PlotMark, AnyMarkDefinition>>;
    coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>;
    scaleRegistry: ReadonlyMap<string, ScaleDefinition>;
    positionAdjustmentRegistry: ReadonlyMap<string, AnyPositionAdjustmentDefinition>;
    positionScalePolicies: Readonly<Record<string, PositionScalePolicy>> | undefined;
    resolveChannels: (source: MarkDataView) => MarkChannels;
  }>,
): boolean => {
  const operationResolution = resolveMarkOperation(view.mark, { registry: context.markRegistry });
  if (
    !operationResolution.operation.properties ||
    !('placement' in operationResolution.operation.properties) ||
    operationResolution.operation.properties.placement === undefined
  ) {
    return false;
  }

  const markChannels = context.resolveChannels(view);
  const markRanges = calculateMarkPlacementRangeOverrides(
    operationResolution,
    view.dataView.rows,
    {
      frame: context.frame,
      channels: markChannels,
      dimensions: context.dimensions,
      registry: context.positionAdjustmentRegistry,
    },
    {
      boundaryRanges: context.boundaryRanges,
      protectedRoles: context.frame.roles.filter(role =>
        context.markPadding?.protects(context.frame.roleScales?.[role], view.mark),
      ),
    },
  );
  if (markRanges === undefined) return false;

  for (const [role, candidateRange] of Object.entries(markRanges)) {
    if (!isDimensionRole(role)) continue;
    if (context.coordinate !== undefined) {
      assertPlacementRangeCompatible(
        context.plot,
        context.coordinate,
        role,
        { candidateRange, boundaryRange: context.boundaryRanges?.[role] },
        {
          coordinateRegistry: context.coordinateRegistry,
          scaleRegistry: context.scaleRegistry,
          positionScalePolicies: context.positionScalePolicies,
        },
      );
    }

    const currentRange = targetRanges[role];
    targetRanges[role] =
      currentRange === undefined
        ? candidateRange
        : intersectContainmentRanges(currentRange, candidateRange, role, context.scopeId);
  }

  return true;
};

/** 比较两次 placement containment 计算出的各作用域范围映射是否已收敛相等 */
export const arePlacementRangesEqual = (left: ScopedPlacementRanges, right: ScopedPlacementRanges): boolean => {
  if (left.size !== right.size) return false;

  for (const [scopeId, leftByRole] of left) {
    const rightByRole = right.get(scopeId);
    if (rightByRole === undefined) return false;

    const roles = Object.keys(leftByRole);
    if (roles.length !== Object.keys(rightByRole).length) return false;

    for (const role of roles) {
      if (!isDimensionRole(role)) return false;
      const leftRange = leftByRole[role];
      const rightRange = rightByRole[role];
      if (leftRange === undefined || rightRange === undefined || !areRangesEqual(leftRange, rightRange)) {
        return false;
      }
    }
  }

  return true;
};

/** 显式 continuous range 不允许被 placement containment 静默收窄 */
const assertPlacementRangeCompatible = (
  plot: IRPlot,
  coordinate: IRPlotCoordinateOperation,
  role: DimensionRole,
  { candidateRange, boundaryRange }: { candidateRange: NumericRange; boundaryRange: NumericRange | undefined },
  {
    coordinateRegistry,
    scaleRegistry,
    positionScalePolicies,
  }: {
    coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>;
    scaleRegistry: ReadonlyMap<string, ScaleDefinition>;
    positionScalePolicies: Readonly<Record<string, PositionScalePolicy>> | undefined;
  },
): void => {
  if (boundaryRange === undefined || areRangesEqual(candidateRange, boundaryRange)) return;

  const definition = requireCoordinateDefinition(coordinate, coordinateRegistry);
  const parsedCoordinate = definition.schema.parse(coordinate) as IRPlotCoordinateOperation;
  const scaleName = readCoordinateScaleNames(definition, parsedCoordinate)[role];
  if (scaleName === undefined) return;

  const scaleOperation = plot.scales.find(operation => operation.name === scaleName);
  if (scaleOperation === undefined) return;

  const authoredRange = (scaleOperation as Record<string, unknown>).range;
  if (
    !Array.isArray(authoredRange) ||
    authoredRange.length !== 2 ||
    !authoredRange.every(value => typeof value === 'number') ||
    resolvePositionScaleContinuity(scaleOperation, { registry: scaleRegistry, positionScalePolicies }) !==
      PositionScaleContinuity.Continuous
  ) {
    return;
  }

  throw new RetikzPlotError(
    `plot: explicit range of scale "${scaleName}" for role "${role}" cannot satisfy position adjustment containment`,
  );
};

/** 求两个同角色投影区间的交集并保持原区间方向；交集为空无剩余可绘区间时抛出错误 */
export const intersectContainmentRanges = (
  currentRange: NumericRange,
  candidateRange: NumericRange,
  role: DimensionRole,
  scopeId: string,
): NumericRange => {
  const low = Math.max(Math.min(...currentRange), Math.min(...candidateRange));
  const high = Math.min(Math.max(...currentRange), Math.max(...candidateRange));
  if (low >= high) {
    throw new RetikzPlotError(
      `plot: position adjustment containment leaves no drawable range for role "${role}" in coordinate view "${scopeId}"`,
    );
  }

  return currentRange[0] <= currentRange[1] ? [low, high] : [high, low];
};

/** 按坐标绑定表判断指定角色所绑定比例尺是否启用了 `reverse` */
export const isBoundRoleReversed = (
  scaleNames: Partial<Record<DimensionRole, string>> | undefined,
  role: DimensionRole,
  scaleByName: ReadonlyMap<string, IRPlotScaleOperation>,
): boolean => {
  const scaleName = scaleNames?.[role];
  return scaleName !== undefined && scaleByName.get(scaleName)?.reverse === true;
};

/** 查询任意坐标操作在指定角色上的绑定比例尺是否启用了 `reverse` */
export const isCoordinateRoleReversed = (
  coordinate: IRPlotCoordinateOperation,
  role: DimensionRole,
  coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>,
  scaleByName: ReadonlyMap<string, IRPlotScaleOperation>,
): boolean =>
  isBoundRoleReversed(
    readCoordinateScaleNames(requireCoordinateDefinition(coordinate, coordinateRegistry), coordinate),
    role,
    scaleByName,
  );

/** 将各角色的生效范围覆盖还原为逻辑范围（供 `roleRangeOverrides` / `PositionScale.setRange` 消费） */
export const resolveLogicalRoleRanges = (
  effectiveRanges: Partial<Record<DimensionRole, NumericRange>>,
  scaleNames: Partial<Record<DimensionRole, string>> | undefined,
  scaleByName: ReadonlyMap<string, IRPlotScaleOperation>,
): Partial<Record<DimensionRole, NumericRange>> => {
  const logical: Partial<Record<DimensionRole, NumericRange>> = {};
  for (const [role, range] of Object.entries(effectiveRanges)) {
    if (!isDimensionRole(role)) continue;
    logical[role] = orientNumericRange(range, isBoundRoleReversed(scaleNames, role, scaleByName));
  }
  return logical;
};

/** 判断坐标帧是否具有可承载背景与区域锚点的二维绘图区 */
export const hasPlotArea = (frame: CoordinateFrame | undefined): boolean =>
  frame !== undefined && frame.supportsPlotArea !== false;

/** 按坐标帧的实际绘图区几何生成背景节点 */
export const buildPlotBackgroundNode = (
  plotArea: BoundsRect,
  frame: CoordinateFrame | undefined,
  fill: IRPaintValue | undefined,
  masterColor: string,
): IRNode | null => {
  if (!hasPlotArea(frame) || fill === undefined || fill === 'none') return null;

  const base = buildCellGeometryNode(plotAreaGeometryOf(plotArea, frame));
  return {
    ...base,
    zIndex: PlotLayerZIndex.Background,
    style: { strokeWidth: 0, color: masterColor, fill },
    layout: { ...base.layout, padding: 0 },
  };
};

/** 在数据图元之上按实际绘图区几何绘制边框 */
export const buildPlotAreaBorderNode = (
  plotArea: BoundsRect,
  frame: CoordinateFrame | undefined,
  border: IRPlotAreaDefaults['border'],
  masterColor: string,
): IRNode | null => {
  if (!hasPlotArea(frame) || border === undefined || border === false) return null;

  const base = buildCellGeometryNode(plotAreaGeometryOf(plotArea, frame));
  return {
    ...base,
    zIndex: PlotLayerZIndex.Axis,
    style: {
      color: masterColor,
      fill: 'none',
      stroke: border.stroke ?? 'currentColor',
      strokeWidth: border.strokeWidth ?? 1,
      opacity: border.opacity ?? 1,
    },
    layout: { ...base.layout, padding: 0 },
  };
};

/** 只把 Plot typography 主色投影到 presentation guide 图层，不污染数据 mark 图层 */
export const withGuideMasterColor = (layer: IRScope, masterColor: string): IRScope =>
  layer.defaults?.style?.color === undefined
    ? {
        ...layer,
        defaults: { ...layer.defaults, style: { ...layer.defaults?.style, color: masterColor } },
      }
    : layer;

/** 检查已下沉图层是否含有效 IRPath 并收集实际绘出的 series 键 */
export const inspectRenderedPathLayer = (
  child: IRChild,
  renderedSeries: Set<string | number>,
  inheritedSeries?: string | number,
): boolean => {
  if (isIRPath(child)) {
    const series =
      typeof child.meta?.series === 'string' || typeof child.meta?.series === 'number'
        ? child.meta.series
        : inheritedSeries;
    if (series !== undefined) renderedSeries.add(series);
    return true;
  }
  if (!isIRScope(child)) return false;

  const scopeSeries = child.meta?.series;
  const nextSeries = typeof scopeSeries === 'string' || typeof scopeSeries === 'number' ? scopeSeries : inheritedSeries;
  let hasPath = false;
  for (const item of child.children) {
    if (inspectRenderedPathLayer(item, renderedSeries, nextSeries)) hasPath = true;
  }
  return hasPath;
};

/** 把坐标作用域上下文递归写入下沉产物的元数据，保留输入子图类型 */
export const withScopeContext = <TChild extends IRChild>(child: TChild, context: JsonObject): TChild => {
  if (Object.keys(context).length === 0) return child;
  if (isIRScope(child)) {
    return {
      ...child,
      meta: mergeContextMeta(child.meta, context),
      children: child.children.map(item => withScopeContext(item, context)),
    };
  }

  if (isIRNode(child)) return { ...child, meta: mergeContextMeta(child.meta, context) };
  if (isIRPath(child)) return { ...child, meta: mergeContextMeta(child.meta, context) };

  return child;
};
