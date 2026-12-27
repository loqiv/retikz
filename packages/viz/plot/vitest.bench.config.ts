import { defineConfig, mergeConfig } from 'vitest/config';

import { createNativeEsmBenchConfig } from '../../../scripts/benchmarks/native-esm';
import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter';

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
          title: 'Plot 点图下沉与血缘',
          dimensionLabels: ['入口', '负载', '规模'],
          sourceDirectory: 'src',
          sourceDependencies: [
            '../../kernel/foundation/src',
            '../../kernel/math/src',
            '../../kernel/core/src',
            '../data/src',
          ],
          configFiles: [
            'vite.config.ts',
            'vitest.bench.config.ts',
            'package.json',
            '../../../config/vite/library-config.ts',
            '../../../scripts/benchmarks/scenario.ts',
            '../../../pnpm-lock.yaml',
          ],
          budgets: () => ({
            kind: 'workload',
            metric: 'p50',
            warningMs: 8,
            errorMs: 16,
            rationale: '假设交互更新给下沉和血缘分配半帧，超过一帧需排查。',
          }),
        }),
      ],
    },
  }),
);
