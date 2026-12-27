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
          title: 'Standard 输入归一化',
          dimensionLabels: ['入口', '负载', '规模'],
          sourceDirectory: 'src',
          sourceDependencies: [
            '../../kernel/foundation/src',
            '../../kernel/math/src',
            '../../kernel/core/src',
            '../../kernel/vanilla/src',
            '../layout/src',
            '../extension/src',
            '../standard/src',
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
            rationale: '为一次交互中的输入归一化预留 2–4ms，编译与绘制另计。',
          }),
        }),
      ],
    },
  }),
);
