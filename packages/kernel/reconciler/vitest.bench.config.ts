import { defineConfig, mergeConfig } from 'vitest/config';

import { createNativeEsmBenchConfig } from '../../../scripts/benchmarks/native-esm';
import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter';
import { sceneBenchmarkFiles } from '../_benchmarks/scene-scales';
import { resolveReconcilerBudget } from './benchmarks/_budgets';
import { formatReconcilerComparison } from './benchmarks/_report';

export default defineConfig(
  mergeConfig(createNativeEsmBenchConfig(), {
    test: {
      maxWorkers: 1,
      fileParallelism: false,
      fsModuleCache: false,
      reporters: [
        'verbose',
        new BenchmarkReporter({
          title: 'Reconciler 全量、增量首屏与更新性能报告',
          dimensionLabels: ['测量组', '元素域', '输入/变化', '规模', '策略'],
          appendix: formatReconcilerComparison,
          budgets: resolveReconcilerBudget,
          baselinePath: process.env.RETIKZ_RECONCILER_BENCH_BASELINE,
          runnerId: process.env.RETIKZ_RECONCILER_BENCH_RUNNER_ID,
          sourceDirectory: 'src',
          sourceDependencies: ['../core/src', '../foundation/src', '../math/src'],
          configFiles: [
            ...sceneBenchmarkFiles,
            'vite.config.ts',
            'vitest.bench.config.ts',
            'package.json',
            'tsconfig.json',
            '../../../tsconfig.json',
            '../../../pnpm-workspace.yaml',
            '../../../config/vite/library-config.ts',
          ],
        }),
      ],
      environment: 'node',
      include: [],
      benchmark: { include: ['benchmarks/{scene,reconcile,composite,cache}/**/*.bench.ts'], retainSamples: true },
      pool: 'threads',
    },
  }),
);
