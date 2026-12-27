import { defineConfig, mergeConfig } from 'vitest/config';

import { createNativeEsmBenchConfig } from '../../../scripts/benchmarks/native-esm';
import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter';
import { resolveStandardBudget } from './benchmarks/_budgets';

export default defineConfig(
  mergeConfig(createNativeEsmBenchConfig(), {
    test: {
      environment: 'node',
      fileParallelism: false,
      include: [],
      benchmark: { include: ['benchmarks/**/*.bench.ts'], retainSamples: true },
      reporters: [
        'verbose',
        new BenchmarkReporter({
          title: 'Standard 首次编译与核心下沉',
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
          configFiles: [
            'vite.config.ts',
            'vitest.bench.config.ts',
            'benchmarks/_budgets.ts',
            'package.json',
            '../../../config/vite/library-config.ts',
          ],
          budgets: resolveStandardBudget,
        }),
      ],
    },
  }),
);
