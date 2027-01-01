import { DEFAULT_EPSILON } from '@retikz/math';

import type { CanonicalPathStep } from '../../../resolve';
import type { IRPosition, IRTarget } from '../../../schemas';
import type { EvaluablePosition } from '../../reference';
import type { PathTargetContext } from '../target';

/** 使用 toward 计算已绑定目标的边界裁剪点 */
export const clipTarget = (target: IRTarget, toward: IRPosition, context: PathTargetContext): IRPosition | null =>
  context.targetView.clipTarget(target, toward, context.scopeChain);

/** 判断两个已解析坐标是否在默认几何容差内重合 */
export const isPointWithinTolerance = (a: IRPosition | null, b: IRPosition | null): boolean =>
  !!a && !!b && Math.abs(a[0] - b[0]) <= DEFAULT_EPSILON && Math.abs(a[1] - b[1]) <= DEFAULT_EPSILON;

/** 具有普通目标点、可作为后续 step 前驱的 path step */
export type PathTargetStep = Exclude<
  CanonicalPathStep,
  | { kind: 'cycle' }
  | { kind: 'arc' }
  | { kind: 'circlePath' }
  | { kind: 'ellipsePath' }
  | { kind: 'rectangle' }
  | { kind: 'smooth' }
>;

/** 不具备普通 `to` 目标的几何形状 step kind 集合 */
export const PATH_SHAPE_STEP_KINDS: ReadonlySet<string> = new Set([
  'cycle',
  'rectangle',
  'arc',
  'circlePath',
  'ellipsePath',
  'smooth',
]);

/** 判断 step 是否具有普通 `to` 目标 */
export const isPathTargetStep = (canon: CanonicalPathStep): canon is PathTargetStep =>
  !PATH_SHAPE_STEP_KINDS.has(canon.kind);

type ResolvablePositionOrTarget = IRTarget | EvaluablePosition | string | undefined;

/** 从目标或位置配置中提取一个节点 id，用于引用未找到时的警告 */
export const nodeIdFromResolvableTarget = (target: ResolvablePositionOrTarget): string | undefined => {
  if (target === undefined || Array.isArray(target)) return undefined;
  if (typeof target === 'string') return target;
  if ('id' in target) return target.id;
  if ('between' in target) {
    return nodeIdFromResolvableTarget(target.between[0]) ?? nodeIdFromResolvableTarget(target.between[1]);
  }
  if ('of' in target) return nodeIdFromResolvableTarget(target.of);
  if ('origin' in target) return nodeIdFromResolvableTarget(target.origin);

  return undefined;
};
