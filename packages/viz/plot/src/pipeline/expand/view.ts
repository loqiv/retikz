import type { IRChild, IRNode, IRPaintValue, IRPathBase, IRScope } from '@retikz/core';
import type { ScaleDefinition } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { BoundsRect, Position } from '@retikz/math';

import type { AnyChannelDefinition, AnyCoordinateDefinition, CoordinateFrame, DimensionRole } from '../../contract';
import { PositionScaleContinuity, readCoordinateScaleNames } from '../../contract';
import { RetikzPlotError } from '../../error';
import { isPolarCoordinateFrame } from '../../providers';
import {
  isAxisGuide,
  orientNumericRange,
  requireCoordinateDefinition,
  resolvePositionScaleContinuity,
} from '../../resolve';
import type {
  IRPlot,
  IRPlotAreaDefaults,
  IRPlotAxisGuide,
  IRPlotCoordinateOperation,
  IRPlotGuide,
  IRPlotScaleOperation,
} from '../../schemas';
import { PlotLayerZIndex } from '../../schemas';

/** 各坐标作用域按角色聚合的 placement containment 范围映射 */
export type ScopedPlacementRanges = ReadonlyMap<string, Partial<Record<DimensionRole, readonly [number, number]>>>;

const mergeContextMeta = (meta: JsonObject | undefined, context: JsonObject): JsonObject => ({
  ...(meta ?? {}),
  ...context,
});

const areRangesEqual = (left: readonly [number, number], right: readonly [number, number]): boolean =>
  Math.abs(left[0] - right[0]) <= 1e-6 && Math.abs(left[1] - right[1]) <= 1e-6;

const plotAreaGeometryOf = (plotArea: BoundsRect, frame: CoordinateFrame | undefined) =>
  frame !== undefined && isPolarCoordinateFrame(frame)
    ? { position: frame.center, shape: 'circle' as const, minimumSize: frame.outerRadius * 2 }
    : {
        position: [plotArea.x + plotArea.width / 2, plotArea.y + plotArea.height / 2] as Position,
        shape: 'rectangle' as const,
        minimumSize: { width: plotArea.width, height: plotArea.height },
      };

const isIRScope = (child: IRChild): child is IRScope => !('namespace' in child) && child.type === 'scope';
const isIRNode = (child: IRChild): child is IRNode => !('namespace' in child) && child.type === 'node';
const isIRPath = (child: IRChild): child is IRPathBase => !('namespace' in child) && child.type === 'path';

/** 关闭 axis guide 的 grid 输出，同时保留其它 guide 字段 */
export const withoutAxisGrid = (guides: ReadonlyArray<IRPlotGuide>): Array<IRPlotGuide> =>
  guides.map(guide => (isAxisGuide(guide) && guide.grid !== undefined ? { ...guide, grid: false } : guide));

/** 为指定 scope 启用 axis grid */
export const withEnabledAxisGrid = (guide: IRPlotAxisGuide, coordinateView: string | undefined): IRPlotAxisGuide => ({
  ...guide,
  ...(coordinateView !== undefined ? { coordinateView } : {}),
  grid: guide.grid === undefined || guide.grid === false ? true : guide.grid,
});

/** 比较两次 placement containment 计算出的各作用域范围映射是否已收敛相等 */
export const arePlacementRangesEqual = (left: ScopedPlacementRanges, right: ScopedPlacementRanges): boolean => {
  if (left.size !== right.size) return false;

  for (const [scopeId, leftByRole] of left) {
    const rightByRole = right.get(scopeId);
    if (rightByRole === undefined) return false;

    const roles = Object.keys(leftByRole);
    if (roles.length !== Object.keys(rightByRole).length) return false;

    for (const role of roles) {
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
export const assertPlacementRangeCompatible = (
  plot: IRPlot,
  coordinate: IRPlotCoordinateOperation,
  role: DimensionRole,
  {
    candidateRange,
    boundaryRange,
  }: { candidateRange: readonly [number, number]; boundaryRange: readonly [number, number] | undefined },
  {
    coordinateRegistry,
    scaleRegistry,
    channels,
  }: {
    coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>;
    scaleRegistry: ReadonlyMap<string, ScaleDefinition>;
    channels: ReadonlyArray<AnyChannelDefinition> | undefined;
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
    resolvePositionScaleContinuity(scaleOperation, { registry: scaleRegistry, channels, role }) !==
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
  currentRange: readonly [number, number],
  candidateRange: readonly [number, number],
  role: DimensionRole,
  scopeId: string,
): readonly [number, number] => {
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
export const logicalRoleRangesOf = (
  effectiveRanges: Partial<Record<DimensionRole, readonly [number, number]>>,
  scaleNames: Partial<Record<DimensionRole, string>> | undefined,
  scaleByName: ReadonlyMap<string, IRPlotScaleOperation>,
): Partial<Record<DimensionRole, readonly [number, number]>> => {
  const logical: Partial<Record<DimensionRole, readonly [number, number]>> = {};
  for (const [role, range] of Object.entries(effectiveRanges)) {
    if (range === undefined) continue;
    logical[role] = orientNumericRange(range, isBoundRoleReversed(scaleNames, role, scaleByName));
  }
  return logical;
};

/** 判断坐标帧是否具有可承载背景与区域锚点的二维绘图区 */
export const supportsPlotArea = (frame: CoordinateFrame | undefined): boolean =>
  frame !== undefined && frame.supportsPlotArea !== false;

/** 按坐标帧的实际绘图区几何生成背景节点 */
export const plotBackgroundNode = (
  plotArea: BoundsRect,
  frame: CoordinateFrame | undefined,
  fill: IRPaintValue | undefined,
  masterColor: string,
): IRNode | null => {
  if (!supportsPlotArea(frame) || fill === undefined || fill === 'none') return null;

  const geometry = plotAreaGeometryOf(plotArea, frame);
  return {
    type: 'node',
    position: geometry.position,
    shape: geometry.shape,
    zIndex: PlotLayerZIndex.Background,
    style: { strokeWidth: 0, color: masterColor, fill },
    layout: { minimumSize: geometry.minimumSize, padding: 0 },
  };
};

/** 在数据图元之上按实际绘图区几何绘制边框 */
export const plotAreaBorderNode = (
  plotArea: BoundsRect,
  frame: CoordinateFrame | undefined,
  border: IRPlotAreaDefaults['border'],
  masterColor: string,
): IRNode | null => {
  if (!supportsPlotArea(frame) || border === undefined || border === false) return null;

  const geometry = plotAreaGeometryOf(plotArea, frame);
  return {
    type: 'node',
    position: geometry.position,
    shape: geometry.shape,
    zIndex: PlotLayerZIndex.Axis,
    style: {
      color: masterColor,
      fill: 'none',
      stroke: border.stroke ?? 'currentColor',
      strokeWidth: border.strokeWidth ?? 1,
      opacity: border.opacity ?? 1,
    },
    layout: { minimumSize: geometry.minimumSize, padding: 0 },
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

/** 检查已下沉图层中的 IRPath 信息，区分是否含逐行 datum 路径并收集实际绘出的 series 键 */
export const inspectRenderedPathLayer = (
  child: IRChild,
  renderedSeries: Set<string | number>,
  inheritedSeries?: string | number,
): { hasPath: boolean; hasDatumPath: boolean } => {
  if (child.type === 'path') {
    const meta = (child as { meta?: JsonObject }).meta;
    const series = typeof meta?.series === 'string' || typeof meta?.series === 'number' ? meta.series : inheritedSeries;
    if (series !== undefined) renderedSeries.add(series);
    const hasDatumPath = typeof meta?.transformedIndex === 'number' && Number.isInteger(meta.transformedIndex);
    return { hasPath: true, hasDatumPath };
  }
  if (child.type !== 'scope') return { hasPath: false, hasDatumPath: false };

  const scope = child as IRScope;
  const scopeSeries = scope.meta?.series;
  const nextSeries = typeof scopeSeries === 'string' || typeof scopeSeries === 'number' ? scopeSeries : inheritedSeries;
  let hasPath = false;
  let hasDatumPath = false;
  for (const item of scope.children) {
    const result = inspectRenderedPathLayer(item, renderedSeries, nextSeries);
    if (result.hasPath) hasPath = true;
    if (result.hasDatumPath) hasDatumPath = true;
  }
  return { hasPath, hasDatumPath };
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
