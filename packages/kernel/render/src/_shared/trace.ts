import type { PerformanceTraceSink, ValueOf } from '@retikz/foundation';

/** 渲染后端与会话提交的性能追踪环节 */
export const RenderTracePhase = {
  /** 完整场景渲染提交 */
  Commit: 'commit',
  /** 增量或全量场景更新 */
  Update: 'update',
} as const;

/** 渲染性能追踪环节名称 */
export type RenderTracePhase = ValueOf<typeof RenderTracePhase>;

/** 渲染性能追踪的工作量计数单位 */
export const RenderTraceUnit = {
  /** 后端处理的场景图元 */
  ScenePrimitive: 'scene-primitive',
  /** 运行时单次场景变更提交 */
  SceneChange: 'scene-change',
} as const;

/** 渲染性能追踪计数单位名称 */
export type RenderTraceUnit = ValueOf<typeof RenderTraceUnit>;

/** 向可选性能追踪回调上报一次全量图元渲染事件；回调抛错时静默吞并以免影响渲染 */
export const reportFullRenderTrace = (
  trace: PerformanceTraceSink | undefined,
  owner: string,
  visited: number,
): void => {
  if (trace === undefined) return;
  try {
    trace({
      owner,
      phase: RenderTracePhase.Commit,
      unit: RenderTraceUnit.ScenePrimitive,
      outcome: 'full',
      visited,
      reused: 0,
      changed: visited,
    });
  } catch {
    /* 观测失败不影响绘制结果 */
  }
};
