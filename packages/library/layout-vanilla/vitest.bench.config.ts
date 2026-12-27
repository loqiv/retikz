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
          title: 'Layout Vanilla 输入归一化',
          dimensionLabels: ['路径', '负载', '规模'],
          sourceDirectory: 'src',
          sourceDependencies: [
            '../../kernel/foundation/src',
            '../../kernel/math/src',
            '../../kernel/core/src',
            '../../kernel/vanilla/src',
            '../layout/src',
          ],
          configFiles: [
            'vite.config.ts',
            'vitest.bench.config.ts',
            'package.json',
            '../../../config/vite/library-config.ts',
          ],
          budgets: scenario => {
            if (scenario.id.includes('nested/')) {
              const large = scenario.id.endsWith('n=128');
              return {
                kind: 'workload',
                metric: 'p50',
                warningMs: large ? 4 : 1,
                errorMs: large ? 8 : 2,
                rationale: large
                  ? '重型嵌套容器（385 容器 + 128 条跨层 runtimeInputs 重映射）输入归一化预算，编译与绘制另计。'
                  : '常规嵌套面板（49 容器 + 16 条跨层 runtimeInputs 重映射）输入归一化预算，编译与绘制另计。',
              };
            }
            if (scenario.id.endsWith('n=512')) {
              return {
                kind: 'workload',
                metric: 'p50',
                warningMs: 3,
                errorMs: 6,
                rationale: '大规模扁平布局（512 项）输入归一化预算，编译与绘制另计。',
              };
            }
            if (scenario.id.endsWith('n=128')) {
              return {
                kind: 'workload',
                metric: 'p50',
                warningMs: 1,
                errorMs: 2,
                rationale: '常规密度扁平布局（128 项）输入归一化预算，编译与绘制另计。',
              };
            }
            return {
              kind: 'workload',
              metric: 'p50',
              warningMs: 0.2,
              errorMs: 0.5,
              rationale: '小型扁平布局（16 项）在单帧交互中应保持亚毫秒级输入归一化开销。',
            };
          },
        }),
      ],
    },
  }),
);
