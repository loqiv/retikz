import type { DataRecord } from '../_shared';
import { RetikzDataError } from '../error';
import type { DataView, FieldModel } from '../model';
import { createDataView, FieldMeasurementType } from '../model';
import type { AnyDataReducerImplementation } from '../operators/reducer';
import { resolveDataReducerImplementationRegistry } from '../operators/reducer';
import type { AnyDataRegressionImplementation } from '../operators/regression';
import { resolveDataRegressionImplementationRegistry } from '../operators/regression';
import type { AnyDataSelectorImplementation } from '../operators/selector';
import { resolveDataSelectorImplementationRegistry } from '../operators/selector';
import type { DataLineageOptions, DataLineageRun } from '../provenance';
import {
  createDataLineageRecorder,
  readSourceIndex,
  readSourceIndices,
  toDataLineageOptions,
  tagSourceIndex,
  withGroupProvenance,
} from '../provenance';
import type {
  AnyDataTransformDefinition,
  AnyDataTransformImplementation,
  DataTransformDefinitionRegistries,
  IRDataTransform,
  ParsedDataTransformDeclaration,
  DataTransformContext,
  DataTransformSemanticContext,
} from '../transform';
import {
  collectDerivedOutputFields,
  parseDataTransformDeclarations,
  resolveParsedDataTransforms,
  resolveDataTransformImplementationRegistry,
  resolveDataTransformRegistry,
  sortTransformImplementation,
} from '../transform';
import { assertDataTransformResult, ingestDataTransformResult } from './result';

/** 内置默认变换上下文，提供行来源读取与分组溯源工具 */
export const DEFAULT_DATA_TRANSFORM_CONTEXT: Readonly<DataTransformContext> = Object.freeze({
  readSourceIndex,
  readSourceIndices,
  groupProvenance: withGroupProvenance,
});

/** 同步执行数据变换时传入的选项，仅接受同步计算实现 */
export type ApplyDataTransformsOptions = Readonly<{
  /**
   * 为尚未带来源标记的输入行建立零基索引；已有来源标记始终保留
   * @default false
   */
  provenance?: boolean;
  /**
   * 为 `true` 时使用默认血缘配置，传对象时自定义配置；为 `false` 或省略时不记录执行事件
   * @default false
   */
  lineage?: boolean | DataLineageOptions;
  /** 本次变换使用的语义定义注册表集合（变换与三类算子） */
  registries?: DataTransformDefinitionRegistries;
  /** 显式注册的同步变换实现列表 */
  dataTransformImplementations?: ReadonlyArray<AnyDataTransformImplementation<Array<DataRecord>>>;
  /** 显式注册的同步统计归约实现列表 */
  dataReducerImplementations?: ReadonlyArray<AnyDataReducerImplementation>;
  /** 显式注册的同步行选择实现列表 */
  dataSelectorImplementations?: ReadonlyArray<AnyDataSelectorImplementation>;
  /** 显式注册的同步回归拟合实现列表 */
  dataRegressionImplementations?: ReadonlyArray<AnyDataRegressionImplementation>;
  /** 额外的溯源、`registries` 注册表与计算上下文覆盖项 */
  context?: Partial<DataTransformContext>;
}>;

/** 同步行变换结果，数据行上保留来源标记，血缘事件单独返回 */
export type ApplyDataTransformsResult = Readonly<{
  /** 完成全部变换后的数据行数组 */
  rows: Array<DataRecord>;
  /** 显式启用 `lineage` 时记录的本次运行事件 */
  lineage?: DataLineageRun;
}>;

/** 同步数据视图变换结果 */
export type ApplyDataTransformsToDataViewResult = Readonly<{
  /** 完成全部变换后的完整数据视图 */
  dataView: DataView;
  /** 显式启用 `lineage` 时记录的本次运行事件 */
  lineage?: DataLineageRun;
}>;

/** 仅保留算子语义定义注册表子集，避免向纯语义回调透传同步实现映射 */
const operatorRegistriesOf = (
  registries: DataTransformContext['registries'],
): DataTransformSemanticContext['registries'] =>
  registries === undefined
    ? undefined
    : {
        reducers: registries.reducers,
        selectors: registries.selectors,
        regressions: registries.regressions,
      };

/** 合并顶层与上下文中的算子语义定义注册表，供纯语义回调消费 */
const resolveOperatorDefinitions = (
  options: ApplyDataTransformsOptions,
): DataTransformSemanticContext['registries'] => {
  const top = options.registries;
  const ctx = options.context?.registries;
  if (top === undefined && ctx === undefined) return undefined;
  return {
    reducers: top?.reducers ?? ctx?.reducers,
    selectors: top?.selectors ?? ctx?.selectors,
    regressions: top?.regressions ?? ctx?.regressions,
  };
};

/** 构建同步变换上下文并解析全部算子的同步计算实现；同一类实现同时在顶层与 `context.registries` 传入时显式报错 */
const createSyncContext = (
  registry: ReadonlyMap<string, AnyDataTransformDefinition>,
  options: ApplyDataTransformsOptions,
): DataTransformContext => {
  const ctxRegistries = options.context?.registries;
  const assertNoDuplicateChannel = (channel: string, inContext: unknown, atTopLevel: unknown): void => {
    if (inContext !== undefined && atTopLevel !== undefined)
      throw new RetikzDataError(`data: pass ${channel} either via options or options.context.registries, not both`);
  };

  assertNoDuplicateChannel(
    'transformImplementations',
    ctxRegistries?.transformImplementations,
    options.dataTransformImplementations,
  );
  assertNoDuplicateChannel(
    'reducerImplementations',
    ctxRegistries?.reducerImplementations,
    options.dataReducerImplementations,
  );
  assertNoDuplicateChannel(
    'selectorImplementations',
    ctxRegistries?.selectorImplementations,
    options.dataSelectorImplementations,
  );
  assertNoDuplicateChannel(
    'regressionImplementations',
    ctxRegistries?.regressionImplementations,
    options.dataRegressionImplementations,
  );

  const reducers = options.registries?.reducers ?? ctxRegistries?.reducers;
  const selectors = options.registries?.selectors ?? ctxRegistries?.selectors;
  const regressions = options.registries?.regressions ?? ctxRegistries?.regressions;

  const resolvedRegistries =
    options.registries === undefined &&
    ctxRegistries?.transformImplementations !== undefined &&
    ctxRegistries.reducerImplementations !== undefined &&
    ctxRegistries.selectorImplementations !== undefined &&
    ctxRegistries.regressionImplementations !== undefined
      ? ctxRegistries
      : {
          ...ctxRegistries,
          ...(reducers === undefined ? {} : { reducers }),
          ...(selectors === undefined ? {} : { selectors }),
          ...(regressions === undefined ? {} : { regressions }),
          transformImplementations:
            ctxRegistries?.transformImplementations ??
            resolveDataTransformImplementationRegistry(registry, options.dataTransformImplementations),
          reducerImplementations:
            ctxRegistries?.reducerImplementations ??
            resolveDataReducerImplementationRegistry(reducers, options.dataReducerImplementations),
          selectorImplementations:
            ctxRegistries?.selectorImplementations ??
            resolveDataSelectorImplementationRegistry(selectors, options.dataSelectorImplementations),
          regressionImplementations:
            ctxRegistries?.regressionImplementations ??
            resolveDataRegressionImplementationRegistry(regressions, options.dataRegressionImplementations),
        };
  return {
    ...DEFAULT_DATA_TRANSFORM_CONTEXT,
    ...options.context,
    registries: resolvedRegistries,
  };
};

/** 预先校验全部阶段语义与同步实现，随后按顺序执行变换 */
const applyToView = (
  view: DataView,
  operations: Array<IRDataTransform>,
  options: ApplyDataTransformsOptions,
  parsedDeclarations?: ReadonlyArray<ParsedDataTransformDeclaration>,
  inputValuesVerified = false,
): ApplyDataTransformsToDataViewResult => {
  const registry = options.registries?.transforms ?? resolveDataTransformRegistry();
  const context = createSyncContext(registry, options);
  const inputModel = view.model;
  const resolution = resolveParsedDataTransforms(
    parsedDeclarations ??
      parseDataTransformDeclarations(
        operations.map(operation => ({ operation })),
        registry,
      ),
    inputModel,
    { registries: context.registries },
  );

  const implementations = resolution.stages.map(stage => {
    const implementation = context.registries?.transformImplementations?.get(stage.operation.kind);
    if (implementation === undefined || implementation.definition !== stage.definition)
      throw new RetikzDataError(`data: "${stage.operation.kind}" has no matching synchronous implementation`);

    for (const operator of stage.operators) {
      const matched =
        operator.type === 'reducer'
          ? context.registries?.reducerImplementations?.get(operator.operation.kind)
          : operator.type === 'selector'
            ? context.registries?.selectorImplementations?.get(operator.operation.kind)
            : context.registries?.regressionImplementations?.get(operator.operation.kind);
      if (matched === undefined || matched.definition !== operator.definition)
        throw new RetikzDataError(
          `data: ${operator.type} "${operator.operation.kind}" has no matching synchronous implementation`,
        );
    }

    return implementation;
  });

  const lineageOptions = toDataLineageOptions(options.lineage);
  const lineage = lineageOptions === undefined ? undefined : createDataLineageRecorder(lineageOptions);
  if (options.lineage === false) context.lineage = undefined;
  else if (lineage !== undefined) context.lineage = lineage;
  const activeLineage = context.lineage;
  let rows = options.provenance === true ? tagSourceIndex(view.rows) : view.rows;
  activeLineage?.recordSource(rows);

  // ⚡若输入行刚由 `applyDataTransforms` 的 `describeRows` 全量校验过，且当前阶段为内置纯重排 `sort`（不改写任何字段），
  // 输出行引用与输入完全同集，无需对全部未改列重复执行值域复检
  let rowValuesVerified = inputValuesVerified;

  for (const [operationIndex, stage] of resolution.stages.entries()) {
    const previous = rows;
    const implementation = implementations[operationIndex];

    try {
      rows = implementation.apply(rows, stage.operation as never, context);
    } catch (cause) {
      throw new RetikzDataError(
        `data: transform at index ${operationIndex} failed${cause instanceof RetikzDataError ? `: ${cause.message}` : ''}`,
        {
          cause,
          operationIndex,
          ...(cause instanceof RetikzDataError
            ? {
                code: cause.code,
                ...(cause.details.regressionMethod === undefined
                  ? {}
                  : { regressionMethod: cause.details.regressionMethod }),
              }
            : {}),
        },
      );
    }

    rowValuesVerified = rowValuesVerified && implementation === sortTransformImplementation;
    const model = stage.outputModel;
    // ⚡未开启血缘时，最后一个阶段由返回处的 ingestDataTransformResult 统一校验；中间阶段仍在下一阶段消费前校验
    if (!rowValuesVerified && (operationIndex < resolution.stages.length - 1 || activeLineage !== undefined))
      assertDataTransformResult(model, { rows, model });
    if (activeLineage === undefined) continue;

    const semantic: DataTransformSemanticContext = {
      registries: operatorRegistriesOf(context.registries),
      model: operationIndex === 0 ? inputModel : resolution.stages[operationIndex - 1].outputModel,
    };
    const output = stage.definition.outputModel(stage.operation as never, semantic);
    activeLineage.recordTransformStep({
      operationIndex,
      operation: stage.operation,
      inputRows: previous,
      outputRows: rows,
      inputFields: stage.definition.inputFields?.(stage.operation as never, semantic) ?? [],
      outputFields: collectDerivedOutputFields(output),
    });
  }

  const finalModel = resolution.stages.at(-1)?.outputModel ?? inputModel;
  const dataView =
    rowValuesVerified || (activeLineage !== undefined && resolution.stages.length > 0)
      ? createDataView(rows, finalModel)
      : ingestDataTransformResult(resolution, { rows, model: finalModel });

  return { dataView, ...(lineage === undefined ? {} : { lineage }) };
};

/**
 * 按声明顺序同步推进规范 DataView
 * @param view 已规范化的输入数据视图
 * @param transforms 按顺序执行的变换操作；省略时为空列表
 * @param options 语义注册表、同步计算实现与可选来源/事件记录
 * @returns 完整数据视图及可选执行事件
 * @throws {RetikzDataError} 语义解析、计算或结果校验失败
 */
export const applyDataTransformsToDataView = (
  view: DataView,
  transforms: Array<IRDataTransform> = [],
  options: ApplyDataTransformsOptions = {},
): ApplyDataTransformsToDataViewResult =>
  transforms.length === 0 && options.provenance !== true && !options.lineage
    ? { dataView: view }
    : applyToView(view, transforms, options);

/**
 * 同步对裸数据行数组执行一系列数据变换
 * @description 所有变换会在首个计算前完成完整语义预检，确认通过后按顺序执行一次
 * @param rows 已规范化的输入数据行数组
 * @param operations 按顺序执行的变换操作列表；省略时为空数组
 * @param options 语义注册表、同步计算实现及可选的来源追踪与血缘配置
 * @returns 变换后的数据行数组及可选血缘事件记录
 * @throws {RetikzDataError} 语义解析、缺少同步实现、计算失败或结果校验不通过
 * @example
 * ```ts
 * import { applyDataTransforms } from '@retikz/data';
 *
 * const { rows } = applyDataTransforms(
 *   [
 *     { city: '杭州', sales: 120 },
 *     { city: '上海', sales: 260 },
 *   ],
 *   [{ kind: 'sort', params: { field: 'sales', order: 'descending' } }],
 * );
 * ```
 */
export const applyDataTransforms = (
  rows: Array<DataRecord>,
  operations: Array<IRDataTransform> = [],
  options: ApplyDataTransformsOptions = {},
): ApplyDataTransformsResult => {
  // ⚡同构行游标直索引 + 密集状态数组：同构普通行零 Map 查找、零 Object.hasOwn、仅状态变化时写回
  const describeRows = (inputRows: Array<DataRecord>, fields: ReadonlyArray<string> = []): DataView => {
    // 0: 未见有效值, 1: continuous, 2: categorical, 3: 混合或非法(undefined)
    const keys: Array<string> = [];
    const states: Array<0 | 1 | 2 | 3> = [];
    const keyToIndex = new Map<string, number>();
    let keyCount = 0;

    for (const field of fields) {
      if (!keyToIndex.has(field)) {
        keyToIndex.set(field, keyCount++);
        keys.push(field);
        states.push(0);
      }
    }

    for (const row of inputRows) {
      const proto = Object.getPrototypeOf(row);
      const isPlain = proto === Object.prototype || proto === null;
      let cursor = 0;

      for (const key in row) {
        if (!isPlain && !Object.hasOwn(row, key)) continue;
        let idx: number;
        if (cursor < keyCount && keys[cursor] === key) {
          idx = cursor++;
        } else {
          const found = keyToIndex.get(key);
          if (found === undefined) {
            idx = keyCount++;
            keys.push(key);
            states.push(0);
            keyToIndex.set(key, idx);
          } else {
            idx = found;
          }
        }
        const current = states[idx];
        if (current === 3) continue;
        const value = row[key];
        if (value === undefined) continue;
        let next: 0 | 1 | 2 | 3;
        if (typeof value === 'number') {
          if (Number.isNaN(value)) continue;
          next = !Number.isFinite(value) || current === 2 ? 3 : 1;
        } else if (typeof value === 'string') {
          next = current === 1 ? 3 : 2;
        } else {
          next = 3;
        }
        if (next !== current) states[idx] = next;
      }
    }

    const model: FieldModel = new Array(keyCount);
    for (let i = 0; i < keyCount; i++) {
      const name = keys[i];
      const state = states[i];
      if (state === 1) model[i] = { name, type: FieldMeasurementType.Continuous };
      else if (state === 2) model[i] = { name, type: FieldMeasurementType.Categorical };
      else model[i] = { name };
    }
    return { rows: inputRows, model };
  };

  // 收集变换显式引用的输入字段，确保空行或缺失列也能出现在初始字段模型中
  const collectRowInputFields = (
    declarations: ReadonlyArray<ParsedDataTransformDeclaration>,
    transformOptions: ApplyDataTransformsOptions,
  ): Array<string> => {
    const context: DataTransformSemanticContext = {
      registries: resolveOperatorDefinitions(transformOptions),
      model: [],
    };
    const fields = new Set<string>();

    for (const { declaration, definition } of declarations) {
      for (const field of definition.inputFields?.(declaration.operation as never, context) ?? []) fields.add(field);
    }

    return [...fields];
  };

  if (operations.length === 0 && options.provenance !== true && !options.lineage) return { rows };

  const parsed = parseDataTransformDeclarations(
    operations.map(operation => ({ operation })),
    options.registries?.transforms ?? resolveDataTransformRegistry(),
  );
  const fields = collectRowInputFields(parsed, options);

  const result = applyToView(describeRows(rows, fields), operations, options, parsed, true);
  return { rows: result.dataView.rows, ...(result.lineage === undefined ? {} : { lineage: result.lineage }) };
};
