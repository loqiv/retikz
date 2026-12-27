import { defineConfig, mergeConfig } from 'vitest/config';

import { createNativeEsmBenchConfig } from '../../../scripts/benchmarks/native-esm';
import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter';
import { resolveMathBudget } from './benchmarks/_budgets';

export default defineConfig(
  mergeConfig(createNativeEsmBenchConfig(), {
    test: {
      reporters: [
        'verbose',
        new BenchmarkReporter({
          title: 'Math 单元性能测试报告',
          dimensionLabels: ['算法', '场景', '规模'],
          budgets: resolveMathBudget,
          baselinePath: process.env.RETIKZ_MATH_BENCH_BASELINE,
          runnerId: process.env.RETIKZ_MATH_BENCH_RUNNER_ID,
          sourceDirectory: 'src',
          configFiles: ['vite.config.ts', 'vitest.bench.config.ts', '../../../config/vite/library-config.ts'],
        }),
      ],
      environment: 'node',
      include: [],
      benchmark: {
        include: ['benchmarks/**/*.bench.ts'],
        retainSamples: true,
      },
      pool: 'threads',
    },
  }),
);
