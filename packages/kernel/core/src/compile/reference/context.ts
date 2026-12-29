import type { CanonicalTheme, Transform } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { CanonicalNodeBoundary, NodeBoundaryResolver } from '../../resolve';
import type { IRBetweenPosition, IRNodeTarget, IRPosition } from '../../schemas';
import { isAnchor } from '../../shared';
import type { ComposedScopeTransform } from '../_shared';
import { applyScopeTransform, composeScopeTransform, inverseScopeTransform } from '../_shared';
import type { BoundaryStore } from '../boundary';
import { createBoundaryStore } from '../boundary';
import { evaluatePositionTargetWorld } from './target';
import type { PositionReferenceView, PositionTargetEvaluateContext, ReferenceReadKind } from './types';

/** 创建位置求值上下文所需的编译状态 */
export type InputPositionEvaluateContext = Readonly<{
  /** 当前命名空间 */
  lookupReference: (id: string, kind?: ReferenceReadKind) => PositionReferenceView | undefined;
  /** 与节点布局及路径裁剪共享的几何消费状态 */
  boundaryStore?: BoundaryStore;
  /** 相对定位默认距离 */
  nodeDistance: number;
  /** 当前规范化主题（用于解析方向定位中的 `$spacing.*` Token） */
  theme?: CanonicalTheme;
  /** 当前 Scope 累积 transform */
  transformChain?: ReadonlyArray<Transform>;
  /** traversal 已合成的当前 Scope 变换 */
  composedTransform?: ComposedScopeTransform;
  /** 显式连接面绑定能力 */
  resolveExplicitBoundary?: NodeBoundaryResolver;
}>;

/**
 * 从编译状态创建位置与目标求值上下文
 * @description 直接复用查询返回的布局引用与来源路径，不构造中间引用副本
 */
export const createPositionEvaluateContext = (input: InputPositionEvaluateContext): PositionTargetEvaluateContext => {
  const {
    lookupReference,
    boundaryStore = createBoundaryStore(),
    nodeDistance,
    theme,
    transformChain = [],
    composedTransform,
    resolveExplicitBoundary,
  } = input;

  const transform = composedTransform ?? composeScopeTransform(transformChain);

  const toLocal = (world: IRPosition): IRPosition => inverseScopeTransform(world, transform);
  const toWorld = (local: IRPosition): IRPosition => applyScopeTransform(local, transform);
  const bindNodeTargetBoundary = (
    target: IRNodeTarget,
    reference: PositionReferenceView,
  ): CanonicalNodeBoundary | undefined => {
    if ('position' in reference.geometry) return undefined;
    const boundary = target.boundary;
    if (boundary === undefined || boundary === 'shape' || resolveExplicitBoundary === undefined) return undefined;

    return resolveExplicitBoundary(boundary, {
      visualDefinition: reference.geometry.shape.definition,
      visualParams: reference.geometry.shape.params,
      irPath: reference.irPath,
    });
  };

  const evaluateNodeTargetPoint = (
    target: IRNodeTarget,
    reference: PositionReferenceView,
    canonicalBoundary: CanonicalNodeBoundary | undefined,
  ): IRPosition => {
    const geometry = reference.geometry;
    if ('position' in geometry) {
      if (typeof target.anchor === 'string' && !isAnchor(target.anchor))
        throw new RetikzCoreError(
          RetikzCoreErrorCode.Compile,
          `Unknown anchor '${target.anchor}' for coordinate '${target.id}'`,
        );
      if (typeof target.anchor === 'object')
        throw new RetikzCoreError(
          RetikzCoreErrorCode.Compile,
          '{ side, fraction } is not meaningful on a zero-size target (coordinate)',
        );
      return geometry.position;
    }
    if (target.anchor === undefined) return [geometry.geometry.rect.x, geometry.geometry.rect.y];
    const state = boundaryStore.getOrCreateState(geometry.shape);
    return boundaryStore.getOrCreateAnchor(geometry, target.anchor, target.boundary, canonicalBoundary, {
      irPath: reference.irPath ?? state.irPath,
    });
  };

  const evaluateBetweenWorld = (between: IRBetweenPosition): IRPosition | null =>
    evaluatePositionTargetWorld(between, context).referencePoint;

  const context: PositionTargetEvaluateContext = {
    nodeDistance,
    ...(theme === undefined ? {} : { theme }),
    lookupReference,
    toLocal,
    toWorld,
    bindNodeTargetBoundary,
    evaluateNodeTargetPoint,
    evaluateBetweenWorld,
  };

  return context;
};
