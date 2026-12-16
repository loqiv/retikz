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
        title: 'Standard JSX 转换',
        artifact: 'vite-source',
        dimensionLabels: ['入口', '负载', '规模'],
        sourceDirectory: 'src',
        sourceDependencies: [
          '../../kernel/foundation/src',
          '../../kernel/math/src',
          '../../kernel/core/src',
          '../../kernel/vanilla/src',
          '../../kernel/react/src',
          '../layout/src',
          '../extension/src',
          '../standard/src',
          '../standard-vanilla/src',
        ],
        configFiles: ['vitest.bench.config.ts', 'package.json'],
        budgets: () => ({
          kind: 'workload',
          metric: 'p50',
          blocking: false,
          warningMs: 2,
          errorMs: 4,
          rationale: '规划假设：为一次交互中的 JSX 转换预留 2–4ms，归一化、编译与绘制另计；尚未实测校准。',
        }),
      }),
    ],
  },
});
