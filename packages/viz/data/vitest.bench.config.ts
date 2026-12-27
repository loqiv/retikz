import { defineConfig, mergeConfig } from 'vitest/config';

import { createNativeEsmBenchConfig } from '../../../scripts/benchmarks/native-esm';
import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter';
import { resolveDataBudget } from './benchmarks/_budgets';

export default defineConfig(
  mergeConfig(createNativeEsmBenchConfig(), {
    test: {
      environment: 'node',
      pool: 'threads',
      maxWorkers: 1,
      fileParallelism: false,
      include: [],
      benchmark: { include: ['benchmarks/**/*.bench.ts'], retainSamples: true },
      reporters: [
        'verbose',
        new BenchmarkReporter({
          title: 'Data 性能基准',
          dimensionLabels: ['模块', '操作与输入条件', '规模'],
          sourceDirectory: 'src',
          sourceDependencies: ['../../kernel/foundation/src', '../../kernel/math/src'],
          configFiles: [
            'vite.config.ts',
            'vitest.bench.config.ts',
            'package.json',
            '../../../config/vite/library-config.ts',
            '../../../scripts/benchmarks/scenario.ts',
            '../../../pnpm-lock.yaml',
          ],
          budgets: resolveDataBudget,
          baselinePath: process.env.RETIKZ_DATA_BENCH_BASELINE,
          runnerId: process.env.RETIKZ_DATA_BENCH_RUNNER_ID,
        }),
      ],
    },
  }),
);
