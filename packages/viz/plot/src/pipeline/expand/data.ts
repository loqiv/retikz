import type {
  ApplyDataTransformsOptions,
  DataRecord,
  DataTransformContext,
  DataView,
  Datasets,
  FieldMeasurementTypeMap,
  IRDataExecution,
} from '@retikz/data';
import {
  applyFieldResolver,
  assertFieldOrders,
  resolveFieldOrderRegistry,
  applyDataTransforms,
  resolveFieldFormats,
  createDataView,
  resolveDataRows,
  readFieldPath,
  resolveFieldTypes,
  resolveFormatRegistry,
  resolveDataSelectorRegistry,
  resolveDataRegressionRegistry,
  resolveDataReducerRegistry,
  resolveDataTransformRegistry,
  resolveDataTransformImplementationRegistry,
  resolveDataReducerImplementationRegistry,
  resolveDataSelectorImplementationRegistry,
  resolveDataRegressionImplementationRegistry,
} from '@retikz/data';

import { DEFAULT_PLOT_WARNINGS, PlotWarningCode } from '../../contract';
import { RetikzPlotError } from '../../error';
import { MARK_REGISTRY, resolvePositionAdjustmentRegistry, resolvePlotScaleRegistry } from '../../providers';
import { assertSourceEncodingFieldsAvailable } from '../../resolve';
import type { IRPlot, IRPlotDataExecution, IRPlotMark } from '../../schemas';
import { collectSourceFieldSets } from '../source-fields';
import type { PlotsLoweringOptions, PreparedPlotRegistries } from './types';

/** 对单个mark应用局部transform，返回该mark实际消费的完整DataView */
export const applyMarkTransforms = (
  mark: IRPlotMark,
  dataView: DataView,
  options: ApplyDataTransformsOptions,
): DataView => {
  const transformDeclarations = mark.transforms;
  if (transformDeclarations === undefined) return dataView;

  return applyDataTransforms(
    dataView,
    transformDeclarations.map(declaration => declaration.operation),
    options,
  ).dataView;
};

/** 校验 datasetFieldMaps 中的数据集与逻辑字段引用，供 lowering 与 locator 共用同一 fail-loud 契约 */
const assertDatasetFieldMaps = (
  spec: IRPlot,
  datasets: Datasets,
  datasetFieldMaps: PlotsLoweringOptions['datasetFieldMaps'],
): void => {
  if (datasetFieldMaps === undefined) return;

  for (const ref of Object.keys(datasetFieldMaps)) {
    if (!Object.hasOwn(datasets, ref))
      throw new RetikzPlotError(`plot: datasetFieldMaps references unknown dataset "${ref}"`);
  }

  if (!Object.hasOwn(datasetFieldMaps, spec.data.reference)) return;

  const fieldMap = datasetFieldMaps[spec.data.reference];
  if (spec.data.model === undefined) {
    throw new RetikzPlotError(
      `plot: datasetFieldMaps for "${spec.data.reference}" requires data.model (no logical field contract without a model)`,
    );
  }

  const declared = new Set(spec.data.model.map(field => field.name));

  for (const logical of Object.keys(fieldMap)) {
    if (!declared.has(logical)) {
      throw new RetikzPlotError(
        `plot: datasetFieldMaps["${spec.data.reference}"] maps unknown logical field "${logical}" (not in data.model)`,
      );
    }
  }
};

/** 为同步 lowering 和异步数据准备建立同一领域注册表 */
export const preparePlotRegistries = (options: PlotsLoweringOptions): PreparedPlotRegistries => {
  const dataTransforms = resolveDataTransformRegistry(options.definitions?.dataTransforms);
  const regressions = resolveDataRegressionRegistry(options.definitions?.dataRegressions);
  const reducers = resolveDataReducerRegistry(options.definitions?.dataReducers);
  const selectors = resolveDataSelectorRegistry(options.definitions?.dataSelectors);
  const transformContext: Partial<DataTransformContext> = {
    registries: {
      regressions,
      reducers,
      selectors,
      transformImplementations: resolveDataTransformImplementationRegistry(
        dataTransforms,
        options.implementations?.dataTransforms,
      ),
      reducerImplementations: resolveDataReducerImplementationRegistry(reducers, options.implementations?.dataReducers),
      selectorImplementations: resolveDataSelectorImplementationRegistry(
        selectors,
        options.implementations?.dataSelectors,
      ),
      regressionImplementations: resolveDataRegressionImplementationRegistry(
        regressions,
        options.implementations?.dataRegressions,
      ),
    },
  };
  const scales = resolvePlotScaleRegistry(options.definitions?.scales);
  const marks = MARK_REGISTRY;
  const positionAdjustments = resolvePositionAdjustmentRegistry(options.definitions?.positionAdjustments);

  return {
    dataTransforms,
    transformContext,
    scales,
    marks,
    positionAdjustments,
    fieldOrders: resolveFieldOrderRegistry(options.definitions?.fieldOrders),
  };
};

/** 准备绑定数据、字段类型及 lowering 所需 registry；先校验 datasetFieldMaps 并恒归一化，transform 由调用方随后执行 */
export const prepareRows = (
  spec: IRPlot,
  datasets: Datasets,
  options: PlotsLoweringOptions,
  ingested: Array<DataRecord>,
  registries: PreparedPlotRegistries = preparePlotRegistries(options),
): {
  /** 规范 rows 与完整逻辑字段模型 */
  dataView: DataView;
  fieldTypeMap: FieldMeasurementTypeMap;
  normalized: Array<DataRecord>;
  /** 本次运行使用的 Plot 领域注册表集合 */
  registries: PreparedPlotRegistries;
} => {
  assertDatasetFieldMaps(spec, datasets, options.datasetFieldMaps);
  assertFieldOrders(spec.data.model, registries.fieldOrders);
  const { dataTransforms, transformContext, marks } = registries;
  const {
    sourceFields: userSourceFields,
    encodingSourceFields,
    facetOnlyFields,
  } = collectSourceFieldSets(spec, dataTransforms, marks, {
    reducers: transformContext.registries?.reducers,
    selectors: transformContext.registries?.selectors,
    regressions: transformContext.registries?.regressions,
  });

  for (const field of spec.data.model ?? []) userSourceFields.add(field.name);
  const fieldMap =
    options.datasetFieldMaps !== undefined && Object.hasOwn(options.datasetFieldMaps, spec.data.reference)
      ? options.datasetFieldMaps[spec.data.reference]
      : undefined;

  const baseTypes = resolveFieldTypes(spec.data.model, ingested, userSourceFields, fieldMap);
  const formatRegistry = resolveFormatRegistry(options.definitions?.formats);
  const { fieldTypeMap: formatTypes, parsers: formatParsers } = resolveFieldFormats(
    spec.data.model,
    baseTypes,
    userSourceFields,
    formatRegistry,
  );
  const fieldTypeEvidence = new Set(
    (spec.data.model ?? [])
      .filter(field => userSourceFields.has(field.name) && (field.type !== undefined || field.format !== undefined))
      .map(field => field.name),
  );

  const resolvedFields = new Set<string>();
  const resolveField = options.resolveField;
  const trackedResolveField: PlotsLoweringOptions['resolveField'] =
    resolveField === undefined
      ? undefined
      : (field, context) => {
          const resolution = resolveField(field, context);
          if (resolution !== undefined) resolvedFields.add(field);
          if (resolution?.type !== undefined) fieldTypeEvidence.add(field);
          return resolution;
        };
  const { fieldTypeMap, parsers: resolverParsers } = applyFieldResolver(formatTypes, {
    userSourceFields,
    model: spec.data.model,
    dataReference: spec.data.reference,
    fieldMap,
    resolveField: trackedResolveField,
  });

  const parsers = new Map([...formatParsers, ...resolverParsers]);
  // 任一通道值告警启用时，由 @retikz/data 在归一化热循环中登记非空非法格子，确保仅开启 missing-channel-value 时也不会把非法连续值误归为缺测
  const enabledWarnings = options.warnings ?? DEFAULT_PLOT_WARNINGS;
  const trackInvalidFields =
    enabledWarnings.includes(PlotWarningCode.InvalidChannelValue) ||
    enabledWarnings.includes(PlotWarningCode.MissingChannelValue);
  const declaredModelFields = new Set((spec.data.model ?? []).map(declaration => declaration.name));
  // 仅用于分面分区且未声明模型、映射、格式或 resolveField 的字段保留原始 JSON 标量类型（避免将 boolean/null 强转为字符串或缺测）
  const rowFieldTypeMap: FieldMeasurementTypeMap =
    facetOnlyFields.size === 0
      ? fieldTypeMap
      : new Map(
          [...fieldTypeMap].filter(
            ([field]) =>
              !facetOnlyFields.has(field) ||
              declaredModelFields.has(field) ||
              parsers.has(field) ||
              resolvedFields.has(field) ||
              (fieldMap !== undefined && Object.hasOwn(fieldMap, field)),
          ),
        );
  const normalized = resolveDataRows(ingested, rowFieldTypeMap, fieldMap, parsers, { trackInvalidFields });

  assertSourceEncodingFieldsAvailable({
    reference: spec.data.reference,
    rows: ingested,
    encodingSourceFields,
    declaredModelFields,
    parsers,
    resolvedFields,
    fieldMap,
  });

  for (const field of userSourceFields) {
    const hasUsableObservation = normalized.some(row => {
      const value = readFieldPath(row, field);
      return typeof value === 'number' ? Number.isFinite(value) : value !== undefined && value !== null;
    });
    if (hasUsableObservation) fieldTypeEvidence.add(field);
  }

  return {
    dataView: createDataView(
      normalized,
      [...userSourceFields].map(name => {
        const type = fieldTypeEvidence.has(name) ? rowFieldTypeMap.get(name) : undefined;
        const order = spec.data.model?.find(field => field.name === name)?.order;
        return { name, ...(type === undefined ? {} : { type }), ...(order === undefined ? {} : { order }) };
      }),
    ),
    fieldTypeMap: rowFieldTypeMap,
    normalized,
    registries,
  };
};

/** 选择指定数据作用域的稀疏执行策略，保留 Data 执行器默认值及声明级覆盖 */
export const getPlotDataExecution = (
  execution: IRPlotDataExecution | undefined,
  scope: 'root' | 'marks',
): IRDataExecution | undefined => (execution !== undefined && 'root' in execution ? execution[scope] : execution);
