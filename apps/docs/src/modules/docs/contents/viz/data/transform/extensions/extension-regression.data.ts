import { applyDataTransforms, resolveDataRegressionRegistry } from '@retikz/data';
import type { DataRecord, IRDataSmoothTransform } from '@retikz/data';

import { throughOrigin, throughOriginImplementation } from './extension-regression.definition';

/** 自定义拟合观测基线 */
export const originSamples: Array<DataRecord> = [
  { x: 1, y: 3 },
  { x: 2, y: 6 },
  { x: 3, y: 6 },
  { x: 4, y: 9 },
  { x: 5, y: 11 },
  { x: 6, y: 13 },
];

/** 观测偏移控件 */
export type ExtensionRegressionValues = { offset: number };

/** 偏移观测 y，拟合仍要求直线经过原点 */
export const originSamplesOf = (offset: number): Array<DataRecord> =>
  originSamples.map(row => ({ ...row, y: Number(row.y) + offset }));

/** 采样范围包含原点（x = 0..6），便于观察过原点约束 */
export const originOperation: IRDataSmoothTransform = {
  kind: 'smooth',
  params: {
    x: 'x',
    y: 'y',
    method: { kind: 'through-origin' },
    extent: [0, 6],
    sampleCount: 7,
    xAs: 'trendX',
    yAs: 'trendY',
  },
};

const dataRegressionRegistry = resolveDataRegressionRegistry([throughOrigin]);

/** 通过 applyDataTransforms + smooth 执行自定义拟合器，返回预测采样行 */
export const originPredictionsOf = (offset: number): Array<DataRecord> =>
  applyDataTransforms(originSamplesOf(offset), [originOperation], {
    context: { registries: { regressions: dataRegressionRegistry } },
    dataRegressionImplementations: [throughOriginImplementation],
  }).rows;
