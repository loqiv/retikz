import { applyDataTransforms } from '@retikz/data';
import type { DataRecord, IRDataJitterTransform } from '@retikz/data';

import { numericRowsOf } from './derivation.data';

/** 本节控件对应的变换参数 */
export type NumericJitterValues = { axis: string; amount: number; seed: number };
/** 计算与展示共用同一组输入 */
export const numericJitterRowsOf = (): Array<DataRecord> =>
  numericRowsOf().map((row, index) => ({ team: row.team, x: Math.floor(index / 2), y: row.value }));
/** 使用公开 kind / params 声明实际变换 */
export const numericJitterOperationOf = (values: NumericJitterValues): IRDataJitterTransform => ({
  kind: 'jitter',
  params:
    values.axis === 'both'
      ? { axis: 'both', xField: 'x', yField: 'y', amount: values.amount, seed: values.seed }
      : values.axis === 'y'
        ? { axis: 'y', yField: 'y', amount: values.amount, seed: values.seed }
        : { axis: 'x', xField: 'x', amount: values.amount, seed: values.seed },
});
/** 执行当前控件对应的真实变换 */
export const numericJitterResultOf = (values: NumericJitterValues): Array<DataRecord> =>
  applyDataTransforms(numericJitterRowsOf(), [numericJitterOperationOf(values)]).rows;
