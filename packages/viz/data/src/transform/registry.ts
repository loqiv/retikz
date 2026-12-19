import type { DataRecord } from '../_shared';
import { buildImplementationRegistry, runDataComputationAsync } from '../_shared';
import { RetikzDataError } from '../error';
import { computeAnnotate, computeSummarize } from './aggregation/apply';
import {
  annotateTransformDefinition,
  annotateTransformImplementation,
  summarizeTransformDefinition,
  summarizeTransformImplementation,
} from './aggregation/definitions';
import type { AnyDataTransformDefinition, AnyDataTransformImplementation } from './contract';
import { defineDataTransformImplementation } from './contract';
import {
  deriveIntervalTransformDefinition,
  deriveIntervalTransformImplementation,
  jitterTransformDefinition,
  jitterTransformImplementation,
  normalizeTransformDefinition,
  normalizeTransformImplementation,
  stackTransformDefinition,
  stackTransformImplementation,
} from './derivation/definitions';
import { computeBin } from './distribution/bin';
import {
  binTransformDefinition,
  binTransformImplementation,
  densityTransformDefinition,
  densityTransformImplementation,
} from './distribution/definitions';
import { computeRelate } from './relation/apply';
import { relateTransformDefinition, relateTransformImplementation } from './relation/definitions';
import { computeSelect } from './row/apply';
import {
  selectTransformDefinition,
  selectTransformImplementation,
  sortTransformDefinition,
  sortTransformImplementation,
} from './row/definitions';
import type { GroupComputation } from './shared';
import type { SmoothRegressionFitter } from './trend/auto-regression';
import { smoothTransformDefinition, smoothTransformImplementation } from './trend/definitions';
import { computeSmooth } from './trend/smooth';

/** 内置数据变换语义定义列表，与自定义变换共用同一套注册与分派流程 */
export const BUILTIN_DATA_TRANSFORMS: ReadonlyArray<AnyDataTransformDefinition> = [
  sortTransformDefinition,
  summarizeTransformDefinition,
  selectTransformDefinition,
  annotateTransformDefinition,
  stackTransformDefinition,
  binTransformDefinition,
  normalizeTransformDefinition,
  deriveIntervalTransformDefinition,
  relateTransformDefinition,
  jitterTransformDefinition,
  densityTransformDefinition,
  smoothTransformDefinition,
];

/** 内置同步变换计算实现列表，与 `BUILTIN_DATA_TRANSFORMS` 语义定义一一对应 */
export const BUILTIN_DATA_TRANSFORM_IMPLEMENTATIONS: ReadonlyArray<AnyDataTransformImplementation<Array<DataRecord>>> =
  [
    sortTransformImplementation,
    summarizeTransformImplementation,
    selectTransformImplementation,
    annotateTransformImplementation,
    stackTransformImplementation,
    binTransformImplementation,
    normalizeTransformImplementation,
    deriveIntervalTransformImplementation,
    relateTransformImplementation,
    jitterTransformImplementation,
    densityTransformImplementation,
    smoothTransformImplementation,
  ];

/** 基于给定的异步分组算子与回归拟合器构造内置变换的异步计算实现列表 */
export const createAsyncBuiltinTransformImplementations = (
  computation: GroupComputation,
  regression: SmoothRegressionFitter,
): ReadonlyArray<AnyDataTransformImplementation> => [
  sortTransformImplementation,
  defineDataTransformImplementation({
    definition: summarizeTransformDefinition,
    apply: (rows, operation, context) =>
      runDataComputationAsync(computeSummarize(rows, operation, context, computation)),
  }),
  defineDataTransformImplementation({
    definition: selectTransformDefinition,
    apply: (rows, operation, context) => runDataComputationAsync(computeSelect(rows, operation, context, computation)),
  }),
  defineDataTransformImplementation({
    definition: annotateTransformDefinition,
    apply: (rows, operation, context) =>
      runDataComputationAsync(computeAnnotate(rows, operation, context, computation)),
  }),
  stackTransformImplementation,
  defineDataTransformImplementation({
    definition: binTransformDefinition,
    apply: (rows, operation, context) => runDataComputationAsync(computeBin(rows, operation, context, computation)),
  }),
  normalizeTransformImplementation,
  deriveIntervalTransformImplementation,
  defineDataTransformImplementation({
    definition: relateTransformDefinition,
    apply: (rows, operation, context) => runDataComputationAsync(computeRelate(rows, operation, context, computation)),
  }),
  jitterTransformImplementation,
  densityTransformImplementation,
  defineDataTransformImplementation({
    definition: smoothTransformDefinition,
    apply: (rows, operation, context) => runDataComputationAsync(computeSmooth(rows, operation, context, regression)),
  }),
];

/**
 * 构建数据变换定义注册表，合并内置与自定义定义并校验名称冲突
 * @param custom 自定义变换定义列表；省略时仅包含内置定义
 * @returns 每次调用独立创建的名称到定义映射
 * @throws {RetikzDataError} 变换名称重复时抛出
 */
export const resolveDataTransformRegistry = (
  custom?: ReadonlyArray<AnyDataTransformDefinition>,
): Map<string, AnyDataTransformDefinition> => {
  const registry = new Map(BUILTIN_DATA_TRANSFORMS.map(def => [def.kind, def] as const));

  for (const def of custom ?? []) {
    const { kind } = def;
    if (registry.has(kind)) {
      throw new RetikzDataError(`data: duplicate transform registration: "${kind}"`);
    }

    registry.set(kind, def);
  }

  return registry;
};

/**
 * 构建数据变换计算实现注册表，校验每个实现与已注册语义定义一一对应
 * @template TImplementation 自定义变换实现类型，默认限定为同步实现
 * @param definitions 已注册的变换语义定义映射；省略时使用 `resolveDataTransformRegistry()`
 * @param custom 自定义变换计算实现列表；省略时仅包含内置实现
 * @returns 名称到计算实现的映射，保留同步或异步结果类型
 * @throws {RetikzDataError} 实现重复注册、对应定义未注册，或关联的语义定义对象不一致
 */
export const resolveDataTransformImplementationRegistry = <
  TImplementation extends AnyDataTransformImplementation = AnyDataTransformImplementation<Array<DataRecord>>,
>(
  definitions: ReadonlyMap<string, AnyDataTransformDefinition> = resolveDataTransformRegistry(),
  custom: ReadonlyArray<TImplementation> = [],
): Map<string, TImplementation | AnyDataTransformImplementation<Array<DataRecord>>> =>
  buildImplementationRegistry(definitions, [...BUILTIN_DATA_TRANSFORM_IMPLEMENTATIONS, ...custom]);
