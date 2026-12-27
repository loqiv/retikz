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
          title: 'Standard JSX 转换',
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
          configFiles: [
            'vite.config.ts',
            'vitest.bench.config.ts',
            'package.json',
            '../../../config/vite/library-config.ts',
          ],
          budgets: () => ({
            kind: 'workload',
            metric: 'p50',
            warningMs: 2,
            errorMs: 4,
            rationale: '为一次交互中的 JSX 转换预留 2–4ms，归一化、编译与绘制另计。',
          }),
        }),
      ],
    },
  }),
);
