import { defineConfig } from 'vitest/config';

import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter';
import { resolveStandardBudget } from './benchmarks/_budgets';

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
        title: 'Standard 首次编译与核心下沉',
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
        configFiles: ['vitest.bench.config.ts', 'benchmarks/_budgets.ts', 'package.json'],
        budgets: resolveStandardBudget,
      }),
    ],
  },
});
