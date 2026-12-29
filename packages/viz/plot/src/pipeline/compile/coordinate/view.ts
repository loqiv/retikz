import type { ResolvedThemeTokens } from '@retikz/core';
import type { ScaleDefinition } from '@retikz/data';
import type { BoundsRect, NumericRange } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  AnyPositionAdjustmentDefinition,
  CellGeometry,
  CoordinateFrame,
  MarkChannels,
  PositionScalePolicy,
} from '../../../contract';
import { coordinateRoleNames, PositionScaleContinuity } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { AnyMarkDefinition } from '../../../providers';
import type { MarkDataView, MarkPaddingContext } from '../../../resolve';
import {
  isAxisGuide,
  orientNumericRange,
  readParsedCoordinateScaleNames,
  resolveMarkOperation,
  resolvePositionScaleContinuity,
  withAxisGapOffsets,
} from '../../../resolve';
import type {
  IRPlot,
  IRPlotAxisGuide,
  IRPlotCoordinateOperation,
  IRPlotGuide,
  IRPlotScaleOperation,
  PlotMark,
} from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import { isDimensionRole } from '../../../shared';
import { calculateMarkPlacementRangeOverrides } from '../placement';

/** 各坐标作用域按角色聚合的 placement containment 范围映射 */
export type ScopedPlacementRanges = ReadonlyMap<string, Partial<Record<DimensionRole, NumericRange>>>;

const areRangesEqual = (left: NumericRange, right: NumericRange): boolean =>
  Math.abs(left[0] - right[0]) <= 1e-6 && Math.abs(left[1] - right[1]) <= 1e-6;

/** 从坐标帧提取各位置角色当前生效的范围表 */
export const extractFrameRoleRanges = (frame: CoordinateFrame): Partial<Record<DimensionRole, NumericRange>> => {
  const ranges: Partial<Record<DimensionRole, NumericRange>> = {};
  const xRange = frame.roles.x.scale?.range;
  if (xRange !== undefined) ranges.x = xRange;
  const yRange = frame.roles.y?.scale?.range;
  if (yRange !== undefined) ranges.y = yRange;
  const zRange = frame.roles.z?.scale?.range;
  if (zRange !== undefined) ranges.z = zRange;
  return ranges;
};

/** 应用多视图轴间距偏移，并将源轴引导的显式网格标记延续到新对象 */
export const withAxisGapPreservingExplicitGrid = (
  guides: ReadonlyArray<IRPlotGuide>,
  axisGap: number | undefined,
  isExplicit: (guide: IRPlotAxisGuide) => boolean,
  targetExplicit = new WeakSet<IRPlotAxisGuide>(),
): Readonly<{ guides: Array<IRPlotGuide>; explicitGridGuides: WeakSet<IRPlotAxisGuide> }> => {
  const shifted = withAxisGapOffsets([...guides], axisGap);
  shifted.forEach((guide, index) => {
    const source = guides[index];
    if (isAxisGuide(guide) && isAxisGuide(source) && isExplicit(source)) {
      targetExplicit.add(guide);
    }
  });
  return { guides: shifted, explicitGridGuides: targetExplicit };
};

/** 校验显式声明 `selected` 网格投放策略的坐标轴至少命中一个目标作用域或分面面板 */
export const assertSelectedGridHasTargets = (
  guides: ReadonlyArray<IRPlotGuide>,
  isSelected: (guide: IRPlotAxisGuide) => boolean,
  hasTarget: (guide: IRPlotAxisGuide) => boolean,
  targetLabel: 'target scope' | 'target facet panel',
): void => {
  for (const guide of guides) {
    if (!isAxisGuide(guide) || !isSelected(guide)) continue;
    if (!hasTarget(guide)) {
      throw new RetikzPlotError(
        `plot: axis grid selector for dimension "${guide.dimension}" matches no ${targetLabel}`,
      );
    }
  }
};

/** 取坐标帧对应的绘图区单元格几何；自定义坐标系可经 `frame.plotAreaGeometry` 覆盖 */
export const plotAreaGeometryOf = (plotArea: BoundsRect, frame: CoordinateFrame | undefined): CellGeometry =>
  frame?.plotAreaGeometry ?? {
    position: [plotArea.x + plotArea.width / 2, plotArea.y + plotArea.height / 2],
    shape: 'rectangle',
    minimumSize: { width: plotArea.width, height: plotArea.height },
  };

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
    const coordinateView = coordinateViewFor?.(guide);
    const dispatched: IRPlotAxisGuide = {
      ...guide,
      ...(coordinateView !== undefined ? { coordinateView } : {}),
      grid: guide.grid === undefined || guide.grid === false ? true : guide.grid,
    };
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
    themeTokens?: ResolvedThemeTokens;
    getChannels: (source: MarkDataView) => MarkChannels;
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

  const markChannels = context.getChannels(view);
  const markRanges = calculateMarkPlacementRangeOverrides(
    operationResolution,
    view.dataView.rows,
    {
      frame: context.frame,
      channels: markChannels,
      dimensions: context.dimensions,
      registry: context.positionAdjustmentRegistry,
      themeTokens: context.themeTokens,
    },
    {
      boundaryRanges: context.boundaryRanges,
      protectedRoles:
        context.markPadding === undefined
          ? undefined
          : coordinateRoleNames(context.frame.roles).filter(role =>
              context.markPadding!.protects(context.frame.roles[role]?.scale, view.mark),
            ),
    },
  );
  if (markRanges === undefined) return false;

  for (const [role, candidateRange] of Object.entries(markRanges)) {
    if (!isDimensionRole(role)) continue;
    if (context.coordinate !== undefined) {
      assertPlacementRangeCompatible(
        context.plot.scales,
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
  scales: IRPlot['scales'],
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

  const scaleName = readParsedCoordinateScaleNames(coordinate, coordinateRegistry)[role];
  if (scaleName === undefined) return;

  const scaleOperation = scales.find(operation => operation.name === scaleName);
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

/** 查询任意坐标操作在指定角色上的绑定比例尺是否启用了 `reverse`（经 Definition Schema 解析后读取绑定，确保自定义默认值一致） */
export const isCoordinateRoleReversed = (
  coordinate: IRPlotCoordinateOperation,
  role: DimensionRole,
  coordinateRegistry: ReadonlyMap<string, AnyCoordinateDefinition>,
  scaleByName: ReadonlyMap<string, IRPlotScaleOperation>,
): boolean => isBoundRoleReversed(readParsedCoordinateScaleNames(coordinate, coordinateRegistry), role, scaleByName);

/** 将各角色的生效范围覆盖还原为逻辑范围（供 `roleRangeOverrides` 消费） */
export const calculateLogicalRoleRanges = (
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
  frame !== undefined && frame.plotAreaGeometry !== null;
