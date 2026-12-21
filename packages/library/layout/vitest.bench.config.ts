import { defineConfig } from 'vitest/config';

import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter';

export default defineConfig({
  define: { __DEV__: false },
  test: {
    environment: 'node',
    include: [],
    benchmark: { include: ['benchmarks/**/*.bench.ts'], retainSamples: true },
    reporters: [
      'verbose',
      new BenchmarkReporter({
        title: 'Layout 容器排版与首次编译',
        dimensionLabels: ['入口', '负载', '规模'],
        artifact: 'vite-source',
        sourceDirectory: 'src',
        sourceDependencies: [
          '../../kernel/core/src',
          '../../kernel/reconciler/src',
          '../../kernel/foundation/src',
          '../../kernel/math/src',
        ],
        configFiles: ['vitest.bench.config.ts'],
        budgets: scenario => {
          if (scenario.id.includes('G2/'))
            return {
              kind: 'workload',
              metric: 'p50',
              warningMs: 2,
              errorMs: 8,
              rationale:
                '一次交互中的跨列 Grid 求解，含响应行高；与固定轨相同的单容器帧预算，单列记录，不与占格基线混算。',
            };
          const mount = scenario.id.includes('N1/');
          return {
            kind: 'workload',
            metric: 'p50',
            warningMs: mount ? 16.6 : 2,
            errorMs: mount ? 50 : 8,
            rationale: mount
              ? '假设首次同步编译超过一帧需关注，超过三帧不可接受；不含绘制。'
              : '假设一次交互需完成多个容器，单容器预留 2ms，超过半帧不可接受。',
          };
        },
      }),
    ],
  },
});
