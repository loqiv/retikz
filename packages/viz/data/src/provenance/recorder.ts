import type { DataRecord } from '../_shared';
import { RetikzDataError } from '../error';
import { readFieldPath } from '../model';
import type {
  DataLineageEvent,
  DataLineageOptions,
  DataLineageRecorder,
  DataLineageRun,
  DataSourceIdentity,
  DataSourceIdentityOptions,
  DataValueSampleOptions,
} from './contract';
import { DataSourceIdentityMode } from './contract';
import { readSourceIndicesOf } from './source';

/** `summary` 模式下默认最多保留的来源索引条数 */
const DEFAULT_SOURCE_IDENTITY_LIMIT = 20;

/** 血缘记录器内部使用的归一化配置，已补齐所有开关默认值并将行样本与计算详情收敛为显式白名单或 `false` */
type CanonicalDataLineageOptions = {
  /** 来源索引摘要策略；`false` 表示不记录来源索引 */
  sourceIdentity: false | Required<DataSourceIdentityOptions>;
  /** 是否记录每步变换的摘要事件 */
  transformSteps: boolean;
  /** 是否记录字段输入与输出流向事件 */
  fieldFlow: boolean;
  /** 是否记录统计归约操作摘要事件 */
  reducerOperations: boolean;
  /** 是否记录行选择器操作摘要事件 */
  selectorOperations: boolean;
  /** 变换前后行值样本的白名单配置；`false` 表示不记录行值 */
  rowSamples: false | DataValueSampleOptions;
  /** 归约与选择器计算详情的白名单配置；`false` 表示不记录候选行值 */
  calculationDetails: false | DataValueSampleOptions;
  /** 可选的流式事件消费回调 */
  sink?: (event: DataLineageEvent) => void;
  /** 是否在返回的血缘结果中保留事件数组 */
  retainEvents: boolean;
};

/** 校验并规范行样本白名单配置，要求必须显式指定正整数行数上限与非空字段列表 */
const parseDataSampleOptions = (
  value: false | DataValueSampleOptions | undefined,
  label: string,
): false | DataValueSampleOptions => {
  if (value === undefined || value === false) return false;
  if (!Number.isInteger(value.maxRows) || value.maxRows < 1) {
    throw new RetikzDataError(`data lineage: ${label}.maxRows must be a positive integer`);
  }

  if (value.fields.length === 0) {
    throw new RetikzDataError(`data lineage: ${label}.fields must be a non-empty field whitelist`);
  }

  value.fields.forEach((field, index) => {
    if (field.trim().length === 0) {
      throw new RetikzDataError(`data lineage: ${label}.fields[${index}] must be a non-empty string`);
    }
  });

  return value;
};

/** 解析来源索引记录选项，省略或传 `true` 时默认采用 `summary` 模式与 20 条上限 */
const resolveSourceIdentityOptions = (
  value: DataLineageOptions['sourceIdentity'],
): false | Required<DataSourceIdentityOptions> => {
  if (value === false) return false;
  if (value === true || value === undefined) {
    return { mode: DataSourceIdentityMode.Summary, maxIndices: DEFAULT_SOURCE_IDENTITY_LIMIT };
  }

  const mode = value.mode ?? DataSourceIdentityMode.Summary;
  const maxIndices = value.maxIndices ?? DEFAULT_SOURCE_IDENTITY_LIMIT;
  if (!Number.isInteger(maxIndices) || maxIndices < 1) {
    throw new RetikzDataError('data lineage: sourceIdentity.maxIndices must be a positive integer');
  }

  return { mode, maxIndices };
};

/** 补齐血缘配置各项默认值并校验采样白名单，生成内部统一配置 */
const resolveCanonicalDataLineageOptions = (options: DataLineageOptions = {}): CanonicalDataLineageOptions => ({
  sourceIdentity: resolveSourceIdentityOptions(options.sourceIdentity),
  transformSteps: options.transformSteps ?? true,
  fieldFlow: options.fieldFlow ?? false,
  reducerOperations: options.reducerOperations ?? false,
  selectorOperations: options.selectorOperations ?? false,
  rowSamples: parseDataSampleOptions(options.rowSamples, 'rowSamples'),
  calculationDetails: parseDataSampleOptions(options.calculationDetails, 'calculationDetails'),
  ...(options.sink !== undefined ? { sink: options.sink } : {}),
  retainEvents: options.sink === undefined || options.retainEvents === true,
});

/** 按最大行数与字段白名单裁剪数据行样本，避免泄露未授权字段 */
const sampleRows = (rows: Array<DataRecord>, options: DataValueSampleOptions): Array<DataRecord> =>
  rows.slice(0, options.maxRows).map(row => {
    const out: DataRecord = {};
    for (const field of options.fields) out[field] = readFieldPath(row, field);
    return out;
  });

/** 从数据行中汇总来源索引摘要，按 `summary` / `full` 模式决定是否截断 */
const sourceIdentityOf = (
  rows: Array<DataRecord>,
  options: false | Required<DataSourceIdentityOptions>,
): DataSourceIdentity | undefined => {
  if (options === false) return undefined;

  const indices = readSourceIndicesOf(rows);
  const full = options.mode === DataSourceIdentityMode.Full;
  const visible = full ? indices : indices.slice(0, options.maxIndices);

  return {
    mode: options.mode,
    count: indices.length,
    indices: visible,
    truncated: !full && visible.length < indices.length,
  };
};

/** 将请求级的布尔或对象血缘开关统一转为 `DataLineageOptions`（`false` 转为 `undefined`，`true` 转为默认空对象） */
export const toDataLineageOptions = (options?: boolean | DataLineageOptions): DataLineageOptions | undefined =>
  options === true ? {} : options === false ? undefined : options;

/** 安全调用流式血缘回调，将用户回调抛出的非 `RetikzDataError` 异常统一包装 */
const emitLineageEvent = (
  resolved: CanonicalDataLineageOptions,
  events: Array<DataLineageEvent>,
  event: DataLineageEvent,
): void => {
  if (resolved.retainEvents) events.push(event);
  if (resolved.sink === undefined) return;

  try {
    resolved.sink(event);
  } catch (cause) {
    if (cause instanceof RetikzDataError) throw cause;
    throw new RetikzDataError('data lineage: sink callback failed', { cause });
  }
};

/**
 * 创建数据血缘记录器，同时返回收集到的 `events` 数组引用
 * @param options 血缘开关、采样白名单与流式回调配置；省略时按默认开关记录
 * @returns 兼具写入方法与 `events` 结果列表的记录器对象
 * @throws {RetikzDataError} 采样行数或字段白名单配置不合法
 */
export const createDataLineageRecorder = (options: DataLineageOptions = {}): DataLineageRecorder & DataLineageRun => {
  const resolved = resolveCanonicalDataLineageOptions(options);
  const events: Array<DataLineageEvent> = [];

  const record = (event: DataLineageEvent): void => {
    emitLineageEvent(resolved, events, event);
  };

  return {
    events,
    recordSource: rows => {
      record({
        kind: 'source',
        rowCount: rows.length,
        ...(resolved.sourceIdentity !== false
          ? { sourceIdentity: sourceIdentityOf(rows, resolved.sourceIdentity) }
          : {}),
      });
    },
    recordTransformStep: input => {
      const operationKind = input.operation.kind;
      if (resolved.rowSamples !== false) {
        record({
          kind: 'rowSample',
          operationIndex: input.operationIndex,
          operationKind,
          phase: 'input',
          rows: sampleRows(input.inputRows, resolved.rowSamples),
        });
      }

      if (resolved.transformSteps) {
        record({
          kind: 'transformStep',
          operationIndex: input.operationIndex,
          operationKind,
          inputRowCount: input.inputRows.length,
          outputRowCount: input.outputRows.length,
          inputFields: [...input.inputFields],
          outputFields: [...input.outputFields],
          ...(resolved.sourceIdentity !== false
            ? {
                inputSourceIdentity: sourceIdentityOf(input.inputRows, resolved.sourceIdentity),
                outputSourceIdentity: sourceIdentityOf(input.outputRows, resolved.sourceIdentity),
              }
            : {}),
        });
      }

      if (resolved.fieldFlow) {
        record({
          kind: 'fieldFlow',
          operationIndex: input.operationIndex,
          operationKind,
          inputFields: [...input.inputFields],
          outputFields: [...input.outputFields],
        });
      }

      if (resolved.rowSamples !== false) {
        record({
          kind: 'rowSample',
          operationIndex: input.operationIndex,
          operationKind,
          phase: 'output',
          rows: sampleRows(input.outputRows, resolved.rowSamples),
        });
      }
    },
    recordReducerOperation: input => {
      if (!resolved.reducerOperations) return;

      record({
        kind: 'reducerOperation',
        operationKind: input.operation.kind,
        operation: input.operation,
        inputFields: [...input.inputFields],
        outputFields: [...input.outputFields],
        rowCount: input.rows.length,
        ...(resolved.sourceIdentity !== false
          ? { sourceIdentity: sourceIdentityOf(input.rows, resolved.sourceIdentity) }
          : {}),
        ...(resolved.calculationDetails !== false
          ? { detailRows: sampleRows(input.rows, resolved.calculationDetails) }
          : {}),
      });
    },
    recordSelectorOperation: input => {
      if (!resolved.selectorOperations) return;

      record({
        kind: 'selectorOperation',
        operationKind: input.operation.kind,
        operation: input.operation,
        inputFields: [...input.inputFields],
        rowCount: input.rows.length,
        ...(resolved.sourceIdentity !== false
          ? {
              sourceIdentity: sourceIdentityOf(input.rows, resolved.sourceIdentity),
              selectedSourceIdentity: sourceIdentityOf(input.selectedRows, resolved.sourceIdentity),
            }
          : {}),
        ...(resolved.calculationDetails !== false
          ? { detailRows: sampleRows(input.rows, resolved.calculationDetails) }
          : {}),
      });
    },
  };
};

/** 接入并净化外部或子阶段返回的血缘事件：按当前请求开关过滤事件类型、裁剪样本字段与来源上限，并投递到 `sink` */
export const importDataLineageEvents = (
  events: ReadonlyArray<DataLineageEvent>,
  options: DataLineageOptions,
  operationIndex?: number,
): Array<DataLineageEvent> => {
  const resolved = resolveCanonicalDataLineageOptions(options);
  const retained: Array<DataLineageEvent> = [];

  const identity = (value?: DataSourceIdentity): DataSourceIdentity | undefined => {
    if (value === undefined || resolved.sourceIdentity === false) return undefined;

    const full = resolved.sourceIdentity.mode === DataSourceIdentityMode.Full;
    const indices = full ? [...value.indices] : value.indices.slice(0, resolved.sourceIdentity.maxIndices);
    const truncated = value.truncated || indices.length < value.count;

    return {
      mode: truncated && full ? value.mode : resolved.sourceIdentity.mode,
      count: value.count,
      indices,
      truncated,
    };
  };

  for (const event of events) {
    let safe: DataLineageEvent;

    switch (event.kind) {
      case 'source': {
        const sourceIdentity = identity(event.sourceIdentity);
        safe = {
          kind: event.kind,
          rowCount: event.rowCount,
          ...(sourceIdentity === undefined ? {} : { sourceIdentity }),
        };
        break;
      }
      case 'transformStep': {
        if (!resolved.transformSteps) continue;
        const inputSourceIdentity = identity(event.inputSourceIdentity);
        const outputSourceIdentity = identity(event.outputSourceIdentity);
        safe = {
          kind: event.kind,
          operationIndex: operationIndex ?? event.operationIndex,
          operationKind: event.operationKind,
          inputRowCount: event.inputRowCount,
          outputRowCount: event.outputRowCount,
          inputFields: [...event.inputFields],
          outputFields: [...event.outputFields],
          ...(inputSourceIdentity === undefined ? {} : { inputSourceIdentity }),
          ...(outputSourceIdentity === undefined ? {} : { outputSourceIdentity }),
        };
        break;
      }
      case 'fieldFlow':
        if (!resolved.fieldFlow) continue;
        safe = { ...event, operationIndex: operationIndex ?? event.operationIndex };
        break;
      case 'rowSample':
        if (resolved.rowSamples === false) continue;
        safe = {
          ...event,
          operationIndex: operationIndex ?? event.operationIndex,
          rows: sampleRows(event.rows, resolved.rowSamples),
        };
        break;
      case 'reducerOperation': {
        if (!resolved.reducerOperations) continue;
        const sourceIdentity = identity(event.sourceIdentity);
        const detailRows =
          resolved.calculationDetails === false || event.detailRows === undefined
            ? undefined
            : sampleRows(event.detailRows, resolved.calculationDetails);
        safe = {
          kind: event.kind,
          operationKind: event.operationKind,
          operation: event.operation,
          inputFields: [...event.inputFields],
          outputFields: [...event.outputFields],
          rowCount: event.rowCount,
          ...(sourceIdentity === undefined ? {} : { sourceIdentity }),
          ...(detailRows === undefined ? {} : { detailRows }),
        };
        break;
      }
      case 'selectorOperation': {
        if (!resolved.selectorOperations) continue;
        const sourceIdentity = identity(event.sourceIdentity);
        const selectedSourceIdentity = identity(event.selectedSourceIdentity);
        const detailRows =
          resolved.calculationDetails === false || event.detailRows === undefined
            ? undefined
            : sampleRows(event.detailRows, resolved.calculationDetails);
        safe = {
          kind: event.kind,
          operationKind: event.operationKind,
          operation: event.operation,
          inputFields: [...event.inputFields],
          rowCount: event.rowCount,
          ...(sourceIdentity === undefined ? {} : { sourceIdentity }),
          ...(selectedSourceIdentity === undefined ? {} : { selectedSourceIdentity }),
          ...(detailRows === undefined ? {} : { detailRows }),
        };
        break;
      }
    }

    emitLineageEvent(resolved, retained, safe);
  }

  return retained;
};
