import { defineConfig, mergeConfig } from 'vitest/config';

import { createNativeEsmBenchConfig } from '../../../scripts/benchmarks/native-esm.ts';
import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter.ts';

export default defineConfig(
  mergeConfig(createNativeEsmBenchConfig(), {
    test: {
      environment: 'node',
      include: [],
      benchmark: { include: ['benchmarks/**/*.bench.ts'], retainSamples: true },
      reporters: [
        'verbose',
        new BenchmarkReporter({
          title: 'Extension 单次绘图操作耗时',
          dimensionLabels: ['能力', '操作', '规模'],
          sourceDirectory: 'src',
          sourceDependencies: ['../../kernel/math/src', '../../kernel/core/src', '../../kernel/foundation/src'],
          configFiles: ['vite.config.ts', 'vitest.bench.config.ts', '../../../config/vite/library-config.ts'],
          budgets: scenario => {
            // Reporter 的 id 为「文件名 > 场景路径」，展示维度不参与预算选择。
            const family = scenario.id.split(' > ').at(-1)?.split('/')[0];
            const ribbon = family === 'ribbon';
            if (
              !ribbon &&
              !['clip', 'shape', 'arrow', 'animation', 'boundary', 'mark', 'pattern'].includes(family ?? '')
            )
              throw new Error('未配置 Extension 场景预算: ' + scenario.id);
            return {
              kind: 'workload',
              metric: 'p50',
              warningMs: ribbon ? 1 : 0.1,
              errorMs: ribbon ? 3 : 0.5,
              rationale: ribbon
                ? '消费假设：交互中绘制 4 条 Ribbon，共分配 4ms，超过 12ms 将挤占渲染时间。'
                : '消费假设：同帧约 20 个轻量操作，共分配 2ms，超过 10ms 会挤占其余编译和绘制时间。',
            };
          },
        }),
      ],
    },
  }),
);
