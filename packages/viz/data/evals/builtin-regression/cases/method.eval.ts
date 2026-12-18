import type { IRDataRegressionMethod } from '../../../src';
import type { DataEvalCase } from '../../create-suite';
import { methodCases } from '../../regression-method/cases/method.eval';

/** 方法选择复用开放入口的内置场景；精确参数题只面向内置定义契约 */
export const cases: Array<DataEvalCase<IRDataRegressionMethod>> = [
  ...methodCases
    .filter(item =>
      ['linear', 'quadratic', 'polynomial', 'logarithmic', 'exponential', 'power'].includes(item.expected.kind),
    )
    .map(item => ({ ...item, id: 'builtin-' + item.id })),
  { id: 'B001', task: '用四阶多项式拟合。', expected: { kind: 'polynomial', order: 4 } },
];
