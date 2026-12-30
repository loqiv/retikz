import type {
  CanonicalTheme,
  CompileOccurrenceLocator,
  CompileWarning,
  IRAnchorPosition,
  IRAtPosition,
  IRChild,
  IRScopePosition,
  IRTarget,
  IRTransform,
  Transform,
} from '@retikz/core';
import { BuiltinCompileWarningCode, BuiltinPath, EMPTY_STYLE_DEFAULTS, createBoundaryStore } from '@retikz/core';

import { RetikzReconcilerError, RetikzReconcilerErrorCode } from '../../../error';
import type { CompileRuntime, NamespaceStack } from '../../runtime';
import { createExecutionInvariantError, formatCompileOccurrence } from '../../shared';
import { createLayoutTargetResolver, createTreePositionContext } from '../_shared';
import { createPathResolveContext } from '../leaf';

const PROBE_UNRESOLVED_WARNING_CODES: ReadonlySet<string> = new Set([
  BuiltinCompileWarningCode.UnresolvedNodeReference,
  BuiltinCompileWarningCode.OffsetBaseUnresolved,
  BuiltinCompileWarningCode.PolarOriginUnresolved,
  BuiltinCompileWarningCode.AtTargetUnresolved,
]);

const readsName = (
  target: IRTarget | IRTransform | IRAnchorPosition | IRAtPosition | IRScopePosition | string | undefined,
): boolean => {
  if (target === undefined || Array.isArray(target)) return false;
  if (typeof target === 'string' || 'id' in target) return true;
  if ('target' in target) return readsName(target.target);
  if ('of' in target) return readsName(target.of);
  if ('origin' in target) return readsName(target.origin);
  return 'between' in target && target.between.some(readsName);
};

/** 仅查询态可以保留名称环境；正式交付的借用帧不得逃逸 */
export const unavailablePathTargets = (): never => {
  throw createExecutionInvariantError('Path target queries require an isolated layout snapshot');
};

/** 只有具名引用可能消费局部定义生成的名称，纯数值路径不要求展开兄弟输出 */
export const needsPublishedTargets = (child: IRChild): boolean => {
  if ('namespace' in child) return false;
  if (child.type === 'scope')
    return (
      readsName(child.position) || !!child.transforms?.some(readsName) || child.children.some(needsPublishedTargets)
    );
  if (child.type === 'path') {
    if (child.kind !== undefined && child.kind !== BuiltinPath.Stroke) return true;
    return (
      child.children?.some(
        step =>
          ('to' in step && readsName(step.to)) ||
          ('from' in step && readsName(step.from)) ||
          ('center' in step && readsName(step.center)) ||
          ('points' in step && step.points.some(readsName)),
      ) ?? false
    );
  }
  return readsName(child.position);
};

/** 每次调用绑定当时的可见名称，不保存上一轮的名称环境，并隔离诊断出口与边界缓存 */
export const createProbeTargetResolver = (
  runtime: CompileRuntime,
  queryNamespace: NamespaceStack,
  targetChain: ReadonlyArray<Transform>,
  theme: CanonicalTheme,
) => {
  queryNamespace.setPhase('resolving');
  const silentRuntime: CompileRuntime = {
    ...runtime,
    state: {
      ...runtime.state,
      workspace: {
        ...runtime.state.workspace,
        boundaryStore: createBoundaryStore(),
        diagnosticCollector: { warnings: [], collect: () => {} },
      },
    },
  };
  return createLayoutTargetResolver(
    createTreePositionContext(silentRuntime, targetChain, queryNamespace),
    {
      ...createPathResolveContext(silentRuntime, {
        irPath: ['query'],
        scopeDefaults: EMPTY_STYLE_DEFAULTS,
        theme,
      }),
      warn: undefined,
      scopeDefaults: EMPTY_STYLE_DEFAULTS,
    },
    targetChain,
  );
};

/** 检查探测阶段产生的未解析引用告警，命中时立即以编译错误中止当前试算 */
export const checkProbeWarning = (key: string, occurrence: CompileOccurrenceLocator, warning: CompileWarning): void => {
  if (PROBE_UNRESOLVED_WARNING_CODES.has(warning.code)) {
    throw new RetikzReconcilerError(
      RetikzReconcilerErrorCode.Compile,
      `Composite '${key}' at ${formatCompileOccurrence(occurrence)} cannot layout child with an unresolved reference: ${warning.message}`,
    );
  }
};

/** 嵌套组件可读取回调环境，不能按普通 IR 的输入判断整次试算有效 */
export const isPrimitiveTree = (element: IRChild): boolean =>
  !('namespace' in element) && (element.type !== 'scope' || element.children.every(isPrimitiveTree));

/** 显式局部点定位的 Node 与纯分组不消费祖先变换；名称读写和诊断另在实际执行时核对 */
export const hasLocalPlacement = (element: IRChild): boolean => {
  if ('namespace' in element) return false;
  if (element.type === 'node') return Array.isArray(element.position);
  return (
    element.type === 'scope' &&
    element.position === undefined &&
    element.transforms === undefined &&
    element.children.every(hasLocalPlacement)
  );
};
