import type { BenchmarkBudget, BenchmarkScenario } from '../../../../scripts/benchmarks/types';

/** 按场景前缀与规模档位解析 Standard 包的规划预算，不依赖历史或单机实测值 */
export const resolveStandardBudget = (scenario: BenchmarkScenario): BenchmarkBudget => {
  const id = scenario.id;
  const count = Number(id.match(/\/n=(\d+)/)?.[1] ?? 1);

  if (id.includes('lowering/')) {
    const small = count <= 16;
    return {
      kind: 'workload',
      metric: 'p50',
      warningMs: small ? 0.2 : 1,
      errorMs: small ? 1 : 4,
      rationale: small
        ? '纯同步下沉或盒模型计算属于编译前置步骤，小规模单次需远低于 1ms，避免挤占布局与绘制预算。'
        : '中等规模（64~128 项/顶点）纯同步下沉预留 1ms 预警，超过四分之一帧需排查；不含 Core 编译与绘制。',
    };
  }

  if (id.includes('mount/ribbon-sankey/') || id.includes('mount/ribbon-chord/')) {
    const small = count <= 8;
    return {
      kind: 'workload',
      metric: 'p50',
      warningMs: small ? 2 : 8,
      errorMs: small ? 8 : 25,
      rationale: small
        ? '无标签解析路径流带（8 条）整场首次编译预留约八分之一帧，超过 8ms 需排查解析路径退化；不含绘制。'
        : '无标签解析路径流带（64 条，典型桑基/和弦规模）整场首次编译预留半帧以内，超过 25ms 会拖慢交互；不含绘制。',
    };
  }

  const lightMount = id.includes('mount/circle/') || id.includes('mount/grid/');
  if (lightMount) {
    const small = count <= 8;
    return {
      kind: 'workload',
      metric: 'p50',
      warningMs: small ? 1.5 : 4,
      errorMs: small ? 6 : 16.6,
      rationale: small
        ? '轻量纯几何或静态网格小规模（8 项）整场首次编译预留约十分之一帧，超过 6ms 需排查常数膨胀；不含绘制。'
        : '轻量纯几何或静态网格中等规模（64 项）整场首次编译预留约四分之一帧，超过一帧需排查；不含绘制。',
    };
  }

  const small = count <= 8;
  return {
    kind: 'workload',
    metric: 'p50',
    warningMs: small ? 4 : 16.6,
    errorMs: small ? 16.6 : 50,
    rationale: small
      ? '含布局测量或裁剪的小规模（8 项）整场首次编译预留约四分之一帧，超过一帧需排查常数开销；不含绘制。'
      : '含布局测量、文本折行或裁剪的中等规模（64 项）整场首次编译超过一帧需关注，超过三帧会明显延迟显示；不含绘制。',
  };
};
