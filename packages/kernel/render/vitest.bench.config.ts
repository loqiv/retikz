import { defineConfig, mergeConfig } from 'vitest/config';
import type { ViteUserConfig } from 'vitest/config';

import { createNativeEsmBenchConfig } from '../../../scripts/benchmarks/native-esm';
import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter';
import type { BenchmarkReport } from '../../../scripts/benchmarks/types';
import { sceneBenchmarkFiles } from '../_benchmarks/scene-scales';
import { resolveRenderBudget } from './benchmarks/_budgets';

type RenderBenchConfigOptions = Readonly<{
  env: string;
  include: Array<string>;
  browser?: boolean;
  dimensionLabels: Array<string>;
  appendix?: (report: BenchmarkReport) => string;
}>;

/** Node 静态专项与 Chromium 浏览器矩阵复用同一原生 ESM dist 加载与报告协议 */
export const renderBenchConfig = ({
  env,
  include,
  browser = false,
  dimensionLabels,
  appendix,
}: RenderBenchConfigOptions): ViteUserConfig =>
  mergeConfig(createNativeEsmBenchConfig({ browser }), {
    test: {
      include: [],
      fileParallelism: false,
      maxWorkers: 1,
      benchmark: { include, retainSamples: true },
      reporters: [
        'verbose',
        new BenchmarkReporter({
          title: 'Render 渲染性能（' + env + '）',
          sourceDirectory: 'src',
          sourceDependencies: ['../foundation/src', '../math/src', '../core/src', '../reconciler/src'],
          configFiles: [
            ...sceneBenchmarkFiles,
            'vite.config.ts',
            'vitest.bench.config.ts',
            'vitest.browser.bench.config.ts',
            'package.json',
            '../../../config/vite/library-config.ts',
            'benchmarks/_budgets.ts',
            'benchmarks/_static-workloads.ts',
          ],
          dimensionLabels,
          budgets: resolveRenderBudget,
          ...(appendix === undefined ? {} : { appendix }),
        }),
      ],
    },
  });

export default defineConfig(
  renderBenchConfig({
    env: 'Node 原生 ESM 静态套件',
    include: [
      'benchmarks/_shared/*.bench.ts',
      'benchmarks/_animation/*.bench.ts',
      'benchmarks/_hydration/*.bench.ts',
      'benchmarks/svg/{document,string}.bench.ts',
      'benchmarks/canvas/node-image.bench.ts',
    ],
    dimensionLabels: ['操作', '输入形态', '规模'],
  }),
);
