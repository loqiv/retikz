import type { BenchmarkBudget, BenchmarkScenario } from '../../../../scripts/benchmarks/types';

/** 消费假设预算，不是由测量结果拟合的基线；参考档仍保留 rationale 由共享评估器标记为仅报告 */
export const resolveDataBudget = (scenario: BenchmarkScenario): BenchmarkBudget | undefined => {
  const [module, operation] = scenario.dimensions ?? [];
  if (!module || !operation) return undefined;
  const rows = Number(scenario.id.match(/rows=(\d+)/)?.[1] ?? 0);
  let limits: [number, number];
  let rationale: string;
  if (module === 'format' || operation === 'linear/map' || operation === 'linear/resolve') {
    limits = [0.25, 1];
    rationale = '单次映射或小模型元数据准备只占帧预算的一小部分';
  } else if (module === 'execution' && operation.startsWith('async/prepare')) {
    limits = [0.5, 2];
    rationale = '异步执行器能力预检不计算行数据，应在交互启动前毫秒级完成';
  } else if (module === 'execution' || /density|smooth|regression\/(polynomial|evaluate)/.test(operation)) {
    limits = rows <= 1000 ? [4, 16.6] : rows <= 10000 ? [16.6, 50] : [50, 200];
    rationale = '完整数据链、多候选回归或核密度采样在准备阶段交付，不含宿主编译、布局与绘制';
  } else {
    limits = rows <= 1000 ? [1, 4] : rows <= 10000 ? [4, 16.6] : [16.6, 50];
    rationale = '单个准备步骤需为后续变换和绘制留时间；十万行为大批量输入';
  }
  return { kind: 'workload', metric: 'p50', warningMs: limits[0], errorMs: limits[1], rationale, blocking: false };
};
