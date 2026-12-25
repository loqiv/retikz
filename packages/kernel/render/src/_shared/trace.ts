import type { ValueOf } from '@retikz/foundation';

/** Render 后端物化与会话更新的 trace 阶段词汇 */
export const RenderTracePhase = {
  /** 完整 Scene 的后端提交 */
  Commit: 'commit',
  /** renderer 的增量或全量更新 */
  Update: 'update',
} as const;

/** Render trace 阶段名称 */
export type RenderTracePhase = ValueOf<typeof RenderTracePhase>;

/** Render 后端工作量计数单位 */
export const RenderTraceUnit = {
  /** 后端处理的 Scene 图元 */
  ScenePrimitive: 'scene-primitive',
  /** 运行时单次场景变更提交 */
  SceneChange: 'scene-change',
} as const;

/** Render trace 计数单位名称 */
export type RenderTraceUnit = ValueOf<typeof RenderTraceUnit>;
