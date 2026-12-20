import { defineConfig } from 'vitest/config';

import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter';

export default defineConfig({
  define: { __DEV__: false },
  test: {
    environment: 'node',
    fileParallelism: false,
    include: [],
    benchmark: { include: ['benchmarks/**/*.bench.ts'], retainSamples: true },
    reporters: [
      'verbose',
      new BenchmarkReporter({
        title: 'Standard 首次编译',
        artifact: 'vite-source',
        dimensionLabels: ['入口', '负载', '规模'],
        sourceDirectory: 'src',
        sourceDependencies: [
          '../../kernel/foundation/src',
          '../../kernel/math/src',
          '../../kernel/core/src',
          '../../kernel/reconciler/src',
          '../layout/src',
          '../extension/src',
        ],
        configFiles: ['vitest.bench.config.ts', 'package.json'],
        budgets: scenario => {
          const light =
            scenario.id.includes('mount/circle/') ||
            scenario.id.includes('mount/grid/') ||
            scenario.id.includes('mount/axes/');
          return {
            kind: 'workload',
            metric: 'p50',
            warningMs: light ? 4 : 16.6,
            errorMs: light ? 16.6 : 50,
            rationale: light
              ? '纯几何或静态网格整场首次编译预留约四分之一帧，超过一帧需排查；不含绘制。'
              : '含布局测量的整场首次编译超过一帧需关注，超过三帧会明显延迟显示；不含绘制。',
          };
        },
      }),
    ],
  },
});
