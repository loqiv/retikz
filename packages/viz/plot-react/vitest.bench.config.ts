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
          title: 'Plot React 声明转换',
          dimensionLabels: ['入口', '负载', '规模'],
          sourceDirectory: 'src',
          sourceDependencies: [
            '../../kernel/foundation/src',
            '../../kernel/math/src',
            '../../kernel/core/src',
            '../data/src',
            '../plot/src',
            '../../kernel/vanilla/src',
            '../plot-vanilla/src',
            '../../kernel/react/src',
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
            warningMs: 2,
            errorMs: 4,
            rationale: '假设一次交互为 React 声明收集与归一化预留 2–4 ms，不包含宿主提交。',
          }),
        }),
      ],
    },
  }),
);
