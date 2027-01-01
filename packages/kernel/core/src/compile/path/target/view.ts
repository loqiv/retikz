import type { PropertyPath } from '@retikz/foundation';

import type { Transform } from '../../../contract';
import type { CanonicalNodeShape } from '../../../resolve';
import type {
  IRNodeTarget,
  IRPosition,
  IRRelativeAccumulateTarget,
  IRRelativeTarget,
  IRTarget,
} from '../../../schemas';
import type { ComposedScopeTransform } from '../../_shared';
import { applyScopeTransform, composeScopeTransform, inverseScopeTransform } from '../../_shared';
import type { BoundaryStore } from '../../boundary';
import { evaluateBoundaryPoint, clipBoundaryPolyline, createBoundaryStore } from '../../boundary';
import type { PositionTargetEvaluateContext } from '../../reference';
import { evaluatePositionTarget } from '../../reference';
import { serializeResourceContent } from '../../resource';
import type { PathTargetView, TargetResolution } from './types';

/** 判断 target 是否为按 id 引用节点或坐标的对象目标 */
const isNodeTarget = (t: IRTarget): t is IRNodeTarget => !Array.isArray(t) && 'id' in t;

/** 判断 target 是否需要由节点边界自动裁剪决定端点 */
export const isAutoBoundaryTarget = (target: IRTarget): boolean =>
  isNodeTarget(target) && target.anchor === undefined && target.offset === undefined;

/** 判断 target 是否为进入 emit 前应被 path 游标归一化的相对端点 */
const isRelative = (t: IRTarget): t is IRRelativeTarget | IRRelativeAccumulateTarget =>
  !Array.isArray(t) && ('relative' in t || 'relativeAccumulate' in t);

/** 在编译阶段绑定路径目标，保留布局引用与来源 */
export const bindPathTarget = (target: IRTarget, context: PositionTargetEvaluateContext): TargetResolution | null => {
  if (isRelative(target)) return null;

  const resolution = evaluatePositionTarget(target, context);

  return {
    target,
    point: resolution.point,
    ...(resolution.reference === undefined || 'position' in resolution.reference.geometry
      ? {}
      : { geometry: resolution.reference.geometry, irPath: resolution.reference.irPath }),
    ...(resolution.canonicalBoundary === undefined ? {} : { canonicalBoundary: resolution.canonicalBoundary }),
  };
};

/** 稳定序列化目标，使绑定与几何消费共享同一查找键 */
export const targetKeyOf = (target: IRTarget): string => {
  // ⚡有限坐标直接组成等价 JSON 键，省去递归副本和通用序列化
  if (Array.isArray(target))
    return Number.isFinite(target[0]) && Number.isFinite(target[1])
      ? `[${target[0]},${target[1]}]`
      : JSON.stringify(target);
  return serializeResourceContent(target);
};

/** 将命名引用注册路径（如 `[..., 'id']` 或 `[..., 'aliasIds', i]`）归一化为所属元素路径 */
const normalizeTargetElementIrPath = (irPath: PropertyPath | undefined): PropertyPath | undefined => {
  if (irPath === undefined) return undefined;
  if (irPath.at(-1) === 'id') return irPath.slice(0, -1);
  if (irPath.length >= 2 && irPath.at(-2) === 'aliasIds') return irPath.slice(0, -2);
  return irPath;
};

/** 构造只读目标查询视图时的可选宿主能力 */
type PathTargetViewOptions = Readonly<{
  warn?: (code: string, message: string, reference?: { irPath?: PropertyPath }) => void;
  boundaryStore?: BoundaryStore;
  resolveTransform?: (chain: ReadonlyArray<Transform>) => ComposedScopeTransform;
}>;

/** 预归一化的目标绑定项，避免热路径重复拆分路径与创建诊断闭包 */
type PreparedTargetBinding = Readonly<{
  binding: TargetResolution;
  elementIrPath?: PropertyPath;
  warn?: (code: string, message: string) => void;
}>;

/** 从目标绑定结果构造只读查询视图，不再访问命名空间或定义注册表 */
export const createPathTargetView = (
  targets: ReadonlyMap<string, TargetResolution>,
  options?: PathTargetViewOptions,
): PathTargetView => {
  const warn = options?.warn;
  const boundaryStore = options?.boundaryStore ?? createBoundaryStore();
  const resolveTransform = options?.resolveTransform ?? composeScopeTransform;
  const byIdentity = new Map<IRTarget, PreparedTargetBinding>();
  let byKey: Map<string, PreparedTargetBinding> | undefined;
  let hasArrayTargets = false;

  for (const binding of targets.values()) {
    // ⚡恒等纯坐标元组无需入表，查询时直接原样返回
    if (Array.isArray(binding.target)) {
      if (binding.geometry === undefined && binding.point === binding.target) {
        continue;
      }
      hasArrayTargets = true;
    }
    const elementIrPath = normalizeTargetElementIrPath(binding.irPath);
    const reference = elementIrPath === undefined ? undefined : { irPath: elementIrPath };
    byIdentity.set(binding.target, {
      binding,
      elementIrPath,
      warn: warn === undefined ? undefined : (code, message) => warn(code, message, reference),
    });
  }

  const entryOf = (target: IRTarget): PreparedTargetBinding | undefined => {
    if (byIdentity.size === 0 || (Array.isArray(target) && !hasArrayTargets)) return undefined;
    // ⚡优先按步骤目标对象身份直查，未命中时再按需建立结构键索引
    const direct = byIdentity.get(target);
    if (direct !== undefined) return direct;
    if (byKey === undefined) {
      byKey = new Map();
      for (const entry of byIdentity.values()) byKey.set(targetKeyOf(entry.binding.target), entry);
    }
    return byKey.get(targetKeyOf(target));
  };

  const getOrCreateBoundaryState = (entry: PreparedTargetBinding, shape: CanonicalNodeShape) => {
    const state = boundaryStore.getOrCreateState(shape);
    return entry.elementIrPath === undefined ? state : { ...state, irPath: entry.elementIrPath };
  };

  const pointOf = (target: IRTarget): IRPosition | null => {
    if (Array.isArray(target) && !hasArrayTargets) return target;
    if (isRelative(target)) return null;

    const entry = entryOf(target);
    if (entry !== undefined) return entry.binding.point;

    return Array.isArray(target) ? target : null;
  };

  return {
    pointOfTarget: target => pointOf(target),
    clipPolylineTarget: (target, points, scopeChain) => {
      if (!isNodeTarget(target) || !isAutoBoundaryTarget(target)) return [...points];
      const entry = entryOf(target);
      const node = entry?.binding.geometry;
      if (entry === undefined || node === undefined) return [...points];

      const { binding } = entry;
      const transform = scopeChain.length === 0 ? undefined : resolveTransform(scopeChain);
      const clipped = clipBoundaryPolyline(
        node,
        transform === undefined ? points : points.map(position => applyScopeTransform(position, transform)),
        {
          boundary: target.boundary,
          canonicalBoundary: binding.canonicalBoundary,
          warn: entry.warn,
          state: getOrCreateBoundaryState(entry, node.shape),
        },
      );
      return transform === undefined ? clipped : clipped.map(position => inverseScopeTransform(position, transform));
    },
    clipTarget: (target, toward, scopeChain) => {
      if (Array.isArray(target) && !hasArrayTargets) return target;
      const entry = entryOf(target);
      const node = entry?.binding.geometry;
      // ⚡复用本次查到的绑定，普通坐标不再重复查表
      if (entry === undefined || node === undefined || !isNodeTarget(target))
        return isRelative(target)
          ? null
          : entry !== undefined
            ? entry.binding.point
            : Array.isArray(target)
              ? target
              : null;

      const { binding } = entry;
      const boundary = target.boundary;
      const transform = scopeChain.length === 0 ? undefined : resolveTransform(scopeChain);
      const towardGlobal = transform === undefined ? toward : applyScopeTransform(toward, transform);
      const state = getOrCreateBoundaryState(entry, node.shape);
      const base =
        target.anchor === undefined
          ? evaluateBoundaryPoint(node, towardGlobal, {
              boundary,
              canonicalBoundary: binding.canonicalBoundary,
              warn: entry.warn,
              state,
            })
          : boundaryStore.getOrCreateAnchor(node, target.anchor, boundary, binding.canonicalBoundary, {
              irPath: state.irPath,
              ...(entry.warn === undefined ? {} : { warn: entry.warn }),
            });
      const global: IRPosition = target.offset ? [base[0] + target.offset[0], base[1] + target.offset[1]] : base;

      return transform === undefined ? global : inverseScopeTransform(global, transform);
    },
  };
};
