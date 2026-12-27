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
          title: 'Plot Vanilla 图层归一化与 SVG 输出',
          dimensionLabels: ['入口', '负载', '规模'],
          sourceDirectory: 'src',
          sourceDependencies: [
            '../../kernel/foundation/src',
            '../../kernel/math/src',
            '../../kernel/core/src',
            '../data/src',
            '../plot/src',
            '../../kernel/vanilla/src',
          ],
          configFiles: [
            'vite.config.ts',
            'vitest.bench.config.ts',
            'package.json',
            '../../../config/vite/library-config.ts',
            '../../../scripts/benchmarks/scenario.ts',
            '../../../pnpm-lock.yaml',
          ],
          budgets: ({ id }) =>
            id.startsWith('svg/')
              ? {
                  kind: 'workload',
                  metric: 'p50',
                  warningMs: 100,
                  errorMs: 200,
                  rationale: '假设独立导出 SVG 的响应预算为 100–200 ms，包含编译和序列化。',
                }
              : {
                  kind: 'workload',
                  metric: 'p50',
                  warningMs: 2,
                  errorMs: 4,
                  rationale: '假设交互更新中输入归一化占用 2–4 ms，后续编译和渲染另计。',
                },
        }),
      ],
    },
  }),
);
