import { defineConfig, mergeConfig } from 'vitest/config';
import type { ViteUserConfig } from 'vitest/config';

import { createNativeEsmBenchConfig } from '../../../scripts/benchmarks/native-esm';
import { BenchmarkReporter } from '../../../scripts/benchmarks/reporter';
import type { BenchmarkBudget, BenchmarkScenario } from '../../../scripts/benchmarks/types';
import { compareBackends } from './benchmarks/_comparison';

/** P50 消费预算：空提交与命中不随背景规模放宽，万级仅报告 */
const budget = ({ dimensions = [] }: BenchmarkScenario): BenchmarkBudget | undefined => {
  const [backend, mode, , change, size] = dimensions;
  if (size === '10000') return undefined;
  const small = Number(size) <= 100;
  if (backend === 'canvas-node') {
    const [warningMs, errorMs] = small ? [25, 50] : [50, 100];
    return {
      kind: 'workload',
      metric: 'p50',
      warningMs,
      errorMs,
      rationale: 'Node 图片导出包含完整 Canvas 绘制与原生 PNG 压缩，按导出交互响应时间预分配',
    };
  }
  const [warningMs, errorMs] =
    change === '空提交' || change === '命中'
      ? [1, 4]
      : mode === '更新'
        ? small
          ? [4, 8]
          : [8, 16.6]
        : small
          ? [4, 8]
          : [25, 50];
  return {
    kind: 'workload',
    metric: 'p50',
    warningMs,
    errorMs,
    rationale: '按一次同步渲染所占交互时间预分配；同规模两后端使用相同预算',
  };
};

/** Node 专项与浏览器矩阵复用报告协议，不比较不同宿主的绝对值 */
export const renderBenchConfig = (env: string, include: Array<string>, browser = false): ViteUserConfig =>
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
            'vite.config.ts',
            'vitest.bench.config.ts',
            'vitest.browser.bench.config.ts',
            'package.json',
            '../../../config/vite/library-config.ts',
            '../reconciler/benchmarks/reconcile/_workload.ts',
          ],
          dimensionLabels: ['后端', '模式', '场景', '变化', '主体数'],
          budgets: budget,
          appendix: compareBackends,
        }),
      ],
    },
  });

export default defineConfig(
  renderBenchConfig('Node 原生 ESM', ['benchmarks/svg/string.bench.ts', 'benchmarks/canvas/node-image.bench.ts']),
);
