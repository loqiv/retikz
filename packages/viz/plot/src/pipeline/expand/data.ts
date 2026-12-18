import type {
  AnyDataTransformDefinition,
  ApplyDataTransformsOptions,
  DataRecord,
  DataView,
  Datasets,
  FieldMeasurementTypeMap,
  IRDataExecution,
  ScaleDefinition,
  DataTransformContext,
} from '@retikz/data';
import {
  applyFieldResolver,
  assertFieldOrders,
  resolveFieldOrderRegistry,
  applyDataTransformsToDataView,
  collectFormatFields,
  createDataView,
  DEFAULT_DATA_TRANSFORM_CONTEXT,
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

import type { AnyPositionAdjustmentDefinition } from '../../contract';
import { markPositionInputs, positionField } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { AnyMarkDefinition } from '../../providers';
import { MARK_REGISTRY, resolvePositionAdjustmentRegistry, resolveScaleRegistry } from '../../providers';
import type { IRPlot, IRPlotDataExecution, IRPlotMark } from '../../schemas';
import { collectSourceFields } from '../source-fields';
import type { PlotsLoweringOptions } from './types';

/** 对单个mark应用局部transform，返回该mark实际消费的完整DataView */
export const applyMarkTransforms = (
  mark: IRPlotMark,
  dataView: DataView,
  options: ApplyDataTransformsOptions,
): DataView => {
  const transformDeclarations = mark.transforms;
  if (transformDeclarations === undefined) return dataView;

  return applyDataTransformsToDataView(
    dataView,
    transformDeclarations.map(declaration => declaration.operation),
    options,
  ).dataView;
};

/**
 * 校验 datasetFieldMaps 中的数据集与逻辑字段引用
 * @description 供 lowering 与 locator 共用，保证两条入口采用相同的 fail-loud 契约
 */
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
export const preparePlotRegistries = (options: PlotsLoweringOptions) => {
  const dataTransformRegistry = resolveDataTransformRegistry(options.definitions?.dataTransforms);
  const transformContext: DataTransformContext = {
    ...DEFAULT_DATA_TRANSFORM_CONTEXT,
    dataRegressionRegistry: resolveDataRegressionRegistry(options.definitions?.dataRegressions),
    dataReducerRegistry: resolveDataReducerRegistry(options.definitions?.dataReducers),
    dataSelectorRegistry: resolveDataSelectorRegistry(options.definitions?.dataSelectors),
  };
  transformContext.dataTransformImplementationRegistry = resolveDataTransformImplementationRegistry(
    dataTransformRegistry,
    options.implementations?.dataTransforms,
  );
  transformContext.dataReducerImplementationRegistry = resolveDataReducerImplementationRegistry(
    transformContext.dataReducerRegistry,
    options.implementations?.dataReducers,
  );
  transformContext.dataSelectorImplementationRegistry = resolveDataSelectorImplementationRegistry(
    transformContext.dataSelectorRegistry,
    options.implementations?.dataSelectors,
  );
  transformContext.dataRegressionImplementationRegistry = resolveDataRegressionImplementationRegistry(
    transformContext.dataRegressionRegistry,
    options.implementations?.dataRegressions,
  );
  const scaleRegistry = resolveScaleRegistry(options.definitions?.scales);
  const markRegistry = MARK_REGISTRY;
  const positionAdjustmentRegistry = resolvePositionAdjustmentRegistry(options.definitions?.positionAdjustments);

  return {
    dataTransformRegistry,
    transformContext,
    scaleRegistry,
    markRegistry,
    positionAdjustmentRegistry,
    fieldOrderRegistry: resolveFieldOrderRegistry(options.definitions?.fieldOrders),
  };
};

/**
 * 准备绑定数据、字段类型及 lowering 所需 registry
 * @description 先校验 datasetFieldMaps，再解析 model / format / resolver 并恒归一化；transform 由调用方在本函数之后执行
 */
export const prepareRows = (
  spec: IRPlot,
  datasets: Datasets,
  options: PlotsLoweringOptions,
  ingested: Array<DataRecord>,
  registries = preparePlotRegistries(options),
): {
  /** 规范 rows 与完整逻辑字段模型 */
  dataView: DataView;
  fieldTypeMap: FieldMeasurementTypeMap;
  normalized: Array<DataRecord>;
  dataTransformRegistry: Map<string, AnyDataTransformDefinition>;
  transformContext: DataTransformContext;
  scaleRegistry: Map<string, ScaleDefinition>;
  markRegistry: Readonly<Record<IRPlotMark['type'], AnyMarkDefinition>>;
  positionAdjustmentRegistry: Map<string, AnyPositionAdjustmentDefinition>;
  fieldOrderRegistry: ReturnType<typeof resolveFieldOrderRegistry>;
} => {
  assertDatasetFieldMaps(spec, datasets, options.datasetFieldMaps);
  assertFieldOrders(spec.data.model, registries.fieldOrderRegistry);
  const {
    dataTransformRegistry,
    transformContext,
    scaleRegistry,
    markRegistry,
    positionAdjustmentRegistry,
    fieldOrderRegistry,
  } = registries;
  const userSourceFields = collectSourceFields(spec, dataTransformRegistry, markRegistry, transformContext);

  for (const field of spec.data.model ?? []) userSourceFields.add(field.name);
  const fieldMap =
    options.datasetFieldMaps !== undefined && Object.hasOwn(options.datasetFieldMaps, spec.data.reference)
      ? options.datasetFieldMaps[spec.data.reference]
      : undefined;

  const baseTypes = resolveFieldTypes(spec.data.model, ingested, userSourceFields, fieldMap);
  const formatRegistry = resolveFormatRegistry(options.definitions?.formats);
  const { fieldTypeMap: formatTypes, parsers: formatParsers } = collectFormatFields(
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

  const resolveField = options.resolveField;
  const trackedResolveField: PlotsLoweringOptions['resolveField'] =
    resolveField === undefined
      ? undefined
      : (field, context) => {
          const resolution = resolveField(field, context);
          if (resolution?.type !== undefined) fieldTypeEvidence.add(field);
          return resolution;
        };
  const { fieldTypeMap, parsers: resolverParsers } = applyFieldResolver(
    formatTypes,
    userSourceFields,
    spec.data.model,
    spec.data.reference,
    fieldMap,
    trackedResolveField,
  );

  const parsers = new Map([...formatParsers, ...resolverParsers]);
  const normalized = resolveDataRows(ingested, fieldTypeMap, fieldMap, parsers);
  const positionFields = new Set<string>();
  for (const mark of spec.marks)
    for (const position of markPositionInputs(mark))
      for (const input of Object.values(position)) {
        const field = positionField(input);
        if (field !== undefined) positionFields.add(field);
      }

  for (const field of userSourceFields) {
    if (
      ingested.length > 0 &&
      positionFields.has(field) &&
      !spec.data.model?.some(declaration => declaration.name === field) &&
      !parsers.has(field) &&
      !ingested.some(row => Object.hasOwn(row, field) || readFieldPath(row, field) !== undefined)
    ) {
      throw new RetikzPlotError(`Plot references source field "${field}" absent from dataset "${spec.data.reference}"`);
    }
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
        const type = fieldTypeEvidence.has(name) ? fieldTypeMap.get(name) : undefined;
        const order = spec.data.model?.find(field => field.name === name)?.order;
        return { name, ...(type === undefined ? {} : { type }), ...(order === undefined ? {} : { order }) };
      }),
    ),
    fieldTypeMap,
    normalized,
    dataTransformRegistry,
    transformContext,
    scaleRegistry,
    markRegistry,
    positionAdjustmentRegistry,
    fieldOrderRegistry,
  };
};

/** 选择指定数据作用域的稀疏执行策略，保留 Data 执行器默认值及声明级覆盖 */
export const getPlotDataExecution = (
  execution: IRPlotDataExecution | undefined,
  scope: 'root' | 'marks',
): IRDataExecution | undefined => (execution !== undefined && 'root' in execution ? execution[scope] : execution);
