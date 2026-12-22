import type { IRChild, IRNode, IRPathBase, IRScope } from '@retikz/core';
import type { JsonObject } from '@retikz/foundation';

import type { AnyCoordinateDefinition, DimensionRole } from '../../contract';
import { readCoordinateScaleNames } from '../../contract';
import { RetikzPlotError } from '../../error';
import { orientNumericRange } from '../../resolve';
import { isAxisGuide } from '../../resolve/composition';
import { requireCoordinateDefinition } from '../../resolve/coordinate';
import type { IRPlotAxisGuide, IRPlotCoordinateOperation, IRPlotGuide, IRPlotScaleOperation } from '../../schemas';

const mergeContextMeta = (meta: JsonObject | undefined, context: JsonObject): JsonObject => ({
  ...(meta ?? {}),
  ...context,
});

/** 关闭 axis guide 的 grid 输出，同时保留其它 guide 字段 */
export const withoutAxisGrid = (guides: ReadonlyArray<IRPlotGuide>): Array<IRPlotGuide> =>
  guides.map(guide => (isAxisGuide(guide) && guide.grid !== undefined ? { ...guide, grid: false } : guide));

/** 为指定 scope 启用 axis grid */
export const withEnabledAxisGrid = (guide: IRPlotAxisGuide, coordinateView: string | undefined): IRPlotAxisGuide => ({
  ...guide,
  ...(coordinateView !== undefined ? { coordinateView } : {}),
  grid: guide.grid === undefined || guide.grid === false ? true : guide.grid,
});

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

const isIRScope = (child: IRChild): child is IRScope => !('namespace' in child) && child.type === 'scope';
const isIRNode = (child: IRChild): child is IRNode => !('namespace' in child) && child.type === 'node';
const isIRPath = (child: IRChild): child is IRPathBase => !('namespace' in child) && child.type === 'path';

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
