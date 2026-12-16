import { expect, it } from 'vitest';

import { createGeneratedUpdate, patchUpdateOptions } from '../../benchmarks/composite/_generated';
import { createUpdateBenchmark } from '../../benchmarks/reconcile/_update';

it.each([
  ['paint', 1],
  ['width', 3],
  ['equal', 0],
] as const)('双向 %s 更新按实际输出统计补丁，不计输入批次', (change, count) => {
  const workload = createGeneratedUpdate(5, 'collection', change);
  const execution = createUpdateBenchmark(workload, 'auto', patchUpdateOptions(5, change));
  try {
    expect(execution.observations).toMatchObject({ outputPatchesForward: count, outputPatchesBackward: count });
  } finally {
    execution.dispose?.();
  }
});

it('强制全量重算即使画面一致也不能充当补丁样本', () => {
  const workload = createGeneratedUpdate(5, 'collection', 'paint');
  expect(() => createUpdateBenchmark(workload, 'full', patchUpdateOptions(5, 'paint'))).toThrow('完整 children');
});
