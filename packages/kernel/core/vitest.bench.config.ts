import { defineConfig, mergeConfig } from 'vitest/config';

import { createNativeEsmBenchConfig } from '../../../scripts/benchmarks/native-esm';
import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter';
import { resolveCoreBudget } from './benchmarks/_budgets';

export default defineConfig(
  mergeConfig(createNativeEsmBenchConfig(), {
    test: {
      maxWorkers: 1,
      fileParallelism: false,
      reporters: [
        'verbose',
        new BenchmarkReporter({
          title: 'Core 单元性能测试报告',
          dimensionLabels: ['操作', '输入形态', '规模'],
          budgets: resolveCoreBudget,
          baselinePath: process.env.RETIKZ_CORE_BENCH_BASELINE,
          runnerId: process.env.RETIKZ_CORE_BENCH_RUNNER_ID,
          sourceDirectory: 'src',
          sourceDependencies: ['../foundation/src', '../math/src'],
          configFiles: ['vite.config.ts', 'vitest.bench.config.ts', '../../../config/vite/library-config.ts'],
        }),
      ],
      environment: 'node',
      include: [],
      benchmark: { include: ['benchmarks/**/*.bench.ts'], retainSamples: true },
      pool: 'threads',
    },
  }),
);
