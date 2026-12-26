import type { CoordinateFrame } from '../../src/contract';
import type { CompiledPlotPlan } from '../../src/pipeline/compile';

/** 从编译计划的规范事实源派生按 scopeId 索引的坐标帧映射，供测试断言使用 */
export const frameByScopeOf = (plan: CompiledPlotPlan): Map<string, CoordinateFrame> =>
  plan.mode.kind === 'root'
    ? new Map(plan.mode.root.scopedFrames.map(scopeFrame => [scopeFrame.scopeId, scopeFrame.frame] as const))
    : new Map(plan.mode.facet.panels.map(panel => [panel.panel.id, panel.frameResolution.frame] as const));

/** 从编译计划按声明顺序取出所有坐标帧 */
export const framesOf = (plan: CompiledPlotPlan): Array<CoordinateFrame> =>
  plan.mode.kind === 'root'
    ? plan.mode.root.scopedFrames.map(scopeFrame => scopeFrame.frame)
    : plan.mode.facet.panels.map(panel => panel.frameResolution.frame);
