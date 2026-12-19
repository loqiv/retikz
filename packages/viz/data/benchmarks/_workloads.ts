import {
  attachSourceIndices,
  readSourceIndex,
  readSourceIndices,
  resolveDataReducerImplementationRegistry,
  resolveDataReducerRegistry,
  resolveDataRegressionImplementationRegistry,
  resolveDataRegressionRegistry,
  resolveDataSelectorImplementationRegistry,
  resolveDataSelectorRegistry,
  resolveDataTransformImplementationRegistry,
  resolveDataTransformRegistry,
} from '@retikz/data';
import type { DataRecord, FieldModel, IRDataTransform } from '@retikz/data';

import { defineAsyncBenchmark, defineBenchmark } from '../../../../scripts/benchmarks/scenario';
import type { AsyncBenchmarkExecution, BenchmarkExecution } from '../../../../scripts/benchmarks/scenario';
import { dataDimensions } from './_dimensions';

/** 同一按行计算场景保持输入条件不变，依次对比三个行数档 */
export const rowCounts = [1_000, 10_000, 100_000] as const;

/** 单场景采样控制：重负载大样本走参考档（3 轮），常规大样本走短采样（10 轮） */
export type DataBenchOptions = Readonly<{
  reference?: boolean;
  shortLatency?: boolean;
}>;

/** 基于公开来源 API 组装组级溯源挂载函数，避免直接导入包内部模块 */
const attachGroupProvenance = (row: DataRecord, members: Array<DataRecord>): DataRecord => {
  const indices: Array<number> = [];
  for (const member of members) {
    const groupIndices = readSourceIndices(member);
    if (groupIndices !== undefined) {
      for (const index of groupIndices) indices.push(index);
      continue;
    }
    const index = readSourceIndex(member);
    if (index !== undefined) indices.push(index);
  }
  return indices.length > 0 ? attachSourceIndices(row, indices) : row;
};

/** 构造统一场景身份：10k/100k 常规档默认使用 10 轮正式短采样以满足 >=10 样本要求，重负载大档显式走参考档 */
const buildIdentity = (module: string, operation: string, size: string, options?: DataBenchOptions) => {
  const [quantity, ...conditions] = size.split(',');
  const reference = options?.reference ?? false;
  const shortLatencySampling =
    !reference && (options?.shortLatency ?? (quantity === 'rows=10000' || quantity === 'rows=100000'));
  return {
    identity: {
      id: [module, operation, ...conditions, quantity].join('/'),
      dimensions: dataDimensions(module, operation, size),
      shortLatencySampling,
    },
    reference,
  };
};

/** 注册一次完整的同步操作；行数表示输入行数而非重复执行次数 */
export const dataBench = <T>(
  module: string,
  operation: string,
  size: string,
  setup: () => BenchmarkExecution<T>,
  options?: DataBenchOptions,
): void => {
  const { identity, reference } = buildIdentity(module, operation, size, options);
  defineBenchmark(identity, setup, reference);
};

/** 注册一次完整的异步操作（如执行器能力预检与异步变换管道） */
export const dataAsyncBench = <T>(
  module: string,
  operation: string,
  size: string,
  setup: () => AsyncBenchmarkExecution<T>,
  options?: DataBenchOptions,
): void => {
  const { identity, reference } = buildIdentity(module, operation, size, options);
  defineAsyncBenchmark(identity, setup, reference);
};

/** 在十进制行数档位中构造无重复的乱序 x，保持可独立验证的线性关系 */
export const makeRows = (count: number, groups = 10, skewed = false) =>
  Array.from({ length: count }, (_, index) => {
    const x = (index * 7919) % count;
    const group = skewed && index % 10 !== 0 ? 0 : (skewed ? Math.floor(index / 10) : index) % groups;
    return { group: 'g' + group, x, y: 2 * x + 1 };
  });

/** 与已绑定的宿主 DataView 一致，模型无须从行键重新推断 */
export const model: FieldModel = [
  { name: 'group', type: 'categorical' },
  { name: 'x', type: 'continuous' },
  { name: 'y', type: 'continuous' },
];

/** 在 setup 中准备宿主可复用的语义和实现注册表 */
export const prepareOptions = () => {
  const transforms = resolveDataTransformRegistry();
  const reducers = resolveDataReducerRegistry();
  const selectors = resolveDataSelectorRegistry();
  const regressions = resolveDataRegressionRegistry();
  const registries = { transforms, reducers, selectors, regressions };
  return {
    registries,
    context: {
      readSourceIndex,
      readSourceIndices,
      groupProvenance: attachGroupProvenance,
      registries: {
        transformImplementations: resolveDataTransformImplementationRegistry(transforms),
        reducers,
        reducerImplementations: resolveDataReducerImplementationRegistry(reducers),
        selectors,
        selectorImplementations: resolveDataSelectorImplementationRegistry(selectors),
        regressions,
        regressionImplementations: resolveDataRegressionImplementationRegistry(regressions),
      },
    },
  };
};

/** 操作声明经同一 definition 解析后才交给其同步计算回调，计时不含注册和解析 */
export const prepareTransform = (operation: IRDataTransform) => {
  const { context } = prepareOptions();
  const implementation = context.registries.transformImplementations.get(operation.kind);
  if (!implementation) throw new Error('Missing benchmark transform: ' + operation.kind);
  const parsed = implementation.definition.schema.parse(operation);
  return (rows: Parameters<typeof implementation.apply>[0]) => implementation.apply(rows, parsed as never, context);
};
