import { createCompositeInputBindings, resolveCompositeInputScope, safeThrownDetail } from '@retikz/core';
import type { IRScene } from '@retikz/core';
import { RetikzError } from '@retikz/foundation';
import { ReconcilerMode, ReconcilerUpdateStrategy } from '@retikz/reconciler';
import type { ReconcilerDiagnostic } from '@retikz/reconciler';
import type { LayerReconcilerOptions, ProcessOptions } from '@retikz/vanilla';

import { RetikzReactErrorCode } from '../error';

/** 隔离调用方 `onDiagnostic` 回调异常，避免破坏 `<Layout>` 渲染与提交链路 */
export const deliverDiagnostic = (
  report: (diagnostic: ReconcilerDiagnostic) => void,
  diagnostic: ReconcilerDiagnostic,
): void => {
  try {
    report(diagnostic);
  } catch (cause) {
    if (__DEV__) console.warn('[retikz] <Layout> onDiagnostic callback failed', cause);
  }
};

/** 将 React 宿主侧捕获的异常规范化为诊断条目 */
export const toReactDiagnostic = (cause: unknown): ReconcilerDiagnostic => {
  let code: string = RetikzReactErrorCode.Kernel;
  try {
    if (cause instanceof RetikzError) code = cause.code;
  } catch {
    // 异常对象可能拒绝读取原型或错误码
  }
  return {
    code,
    phase: 'normalize',
    owner: 'kernel/react',
    severity: 'error',
    message: safeThrownDetail(cause),
    cause,
  };
};

/** 根覆盖不改变子路径，先校验作者输入来源，再将相同路径绑定到本帧 IR */
export const rebindRootCompositeInputs = (
  source: IRScene | undefined,
  target: IRScene,
  compile: ProcessOptions['compile'],
): ProcessOptions['compile'] => {
  if (!source || source === target || !compile?.compositeInputs) return compile;
  const { bindings } = resolveCompositeInputScope(source, compile.compositeInputs);
  return { ...compile, compositeInputs: createCompositeInputBindings(target, bindings) };
};

/** 规范化协调器缺省开关与模式专属字段，避免语义等价的配置切换意外重建会话 */
export const canonicalizeReconcilerOptions = (reconciler: LayerReconcilerOptions | undefined) => {
  const mode = reconciler?.mode ?? ReconcilerMode.Full;
  return {
    mode,
    shouldCaptureArtifacts: reconciler?.shouldCaptureArtifacts === true,
    shouldCaptureProvenance: reconciler?.shouldCaptureProvenance === true,
    updateStrategy:
      mode === ReconcilerMode.Incremental ? (reconciler?.updateStrategy ?? ReconcilerUpdateStrategy.Auto) : undefined,
    trace: reconciler?.trace,
  };
};
