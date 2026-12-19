import type { Awaitable, JsonValue } from '@retikz/foundation';
import type { output, ZodType } from 'zod';
import { literal, strictObject } from 'zod';

import type { DataRecord } from '../_shared';
import type { FieldMeasurementType, FieldModel } from '../model';
import type { AnyDataReducerDefinition, AnyDataReducerImplementation, DataReducerOperator } from '../operators/reducer';
import type {
  AnyDataRegressionDefinition,
  AnyDataRegressionImplementation,
  DataRegressionModel,
  DataRegressionOperator,
} from '../operators/regression';
import type {
  AnyDataSelectorDefinition,
  AnyDataSelectorImplementation,
  DataSelectorOperator,
  RowSelection,
} from '../operators/selector';
import type { DataLineageRecorder } from '../provenance';
import type { IRDataTransform } from './schema';

/** 单个变换输出字段的运行时类型描述 */
export type DataTransformOutputDescriptor = Readonly<{
  /** 产出的逻辑字段名 */
  field: string;
  /** 固定测量类型，或声明继承当前视图中另一个已有字段的类型 */
  type?:
    | FieldMeasurementType
    | Readonly<{
        /** 继承其测量类型的已有输入字段名 */
        from: string;
      }>;
}>;

/** 变换操作对当前字段模型的完整影响 */
export type DataTransformOutputModel =
  | Readonly<{
      /** 保留当前字段模型，并新增或覆盖 `outputs` 列出的字段 */
      kind: 'preserve';
      /** 本次变换新增或覆盖的字段列表 */
      outputs: Array<DataTransformOutputDescriptor>;
    }>
  | Readonly<{
      /** 丢弃原有字段模型，按 `fields` 完整重建输出字段集合 */
      kind: 'replace';
      /** 变换完成后保留的全部字段列表 */
      fields: Array<DataTransformOutputDescriptor>;
    }>;

/** 算子语义定义注册表集合 */
export type DataOperatorRegistries = Readonly<{
  /** 统计归约语义定义注册表；省略时使用内置归约定义 */
  reducers?: ReadonlyMap<string, AnyDataReducerDefinition>;
  /** 行选择器语义定义注册表；省略时使用内置选择器定义 */
  selectors?: ReadonlyMap<string, AnyDataSelectorDefinition>;
  /** 回归方法语义定义注册表；省略时使用内置回归定义 */
  regressions?: ReadonlyMap<string, AnyDataRegressionDefinition>;
}>;

/** 数据变换与算子语义定义注册表集合 */
export type DataTransformDefinitionRegistries = DataOperatorRegistries &
  Readonly<{
    /** 数据变换语义定义注册表；省略时使用内置变换定义 */
    transforms?: ReadonlyMap<string, AnyDataTransformDefinition>;
  }>;

/** 数据变换运行时可访问的语义定义与同步计算实现注册表集合 */
export type DataTransformRegistries = DataOperatorRegistries &
  Readonly<{
    /** 本次运行的同步变换计算实现注册表 */
    transformImplementations?: ReadonlyMap<string, AnyDataTransformImplementation<Array<DataRecord>>>;
    /** 本次运行的同步统计归约实现注册表 */
    reducerImplementations?: ReadonlyMap<string, AnyDataReducerImplementation<DataRecord>>;
    /** 本次运行的同步行选择器实现注册表 */
    selectorImplementations?: ReadonlyMap<string, AnyDataSelectorImplementation<Array<RowSelection>>>;
    /** 本次运行的同步回归实现注册表 */
    regressionImplementations?: ReadonlyMap<string, AnyDataRegressionImplementation<DataRegressionModel>>;
  }>;

/**
 * 变换计算函数可访问的运行时上下文
 * @description 提供行级/组级来源标记的读写方法，以及本次运行的算子注册表与血缘记录器。保行数变换通常浅拷贝行对象即可保留 `SOURCE_INDEX`；改行数变换若一条输出行对应多条源行，应通过 `groupProvenance` 挂载组级来源
 */
export type DataTransformContext = {
  /** 读取单行来源下标；未开启来源追踪或该行未打标记时返回 `undefined` */
  readSourceIndex: (row: DataRecord) => number | undefined;
  /** 读取组级来源下标集合；分箱、汇总或自定义改行数变换的输出行可能携带 */
  readSourceIndices: (row: DataRecord) => Array<number> | undefined;
  /** 为改行数变换的输出行挂载组级来源下标；成员行均无标记时原样返回 */
  groupProvenance: (out: DataRecord, members: Array<DataRecord>) => DataRecord;
  /** 数据血缘记录器；省略时不记录变换、归约或选择事件 */
  lineage?: DataLineageRecorder;
  /** 本次运行使用的语义定义与同步计算实现注册表集合 */
  registries?: DataTransformRegistries;
};

/** 语义分析阶段使用的只读上下文，不读取行数据也不执行计算 */
export type DataTransformSemanticContext = Readonly<{
  /** 当前阶段可见的完整字段模型 */
  model: FieldModel;
  /** 统计归约、行选择与回归语义定义注册表集合 */
  registries?: DataOperatorRegistries;
}>;

/** 变换阶段解析出的子算子及本次请求的语义身份 */
export type DataTransformOperator = DataReducerOperator | DataSelectorOperator | DataRegressionOperator;

/**
 * 数据变换的运行时语义定义
 * @description 描述参数校验、输入输出字段与子算子声明；定义对象仅在运行时注册使用，JSON IR 只保存 `{ kind, params }` 形态的 `IRDataTransform`
 * @template TTransform schema 校验后用于字段分析、子算子声明和执行的数据变换类型
 */
export type DataTransformDefinition<TTransform extends IRDataTransform = IRDataTransform> = {
  /** 变换操作的唯一注册名称 */
  kind: TTransform['kind'];
  /** 完整变换操作 schema，由 `defineDataTransform` 按 `kind` 与 `paramsSchema` 组装 */
  schema: ZodType<TTransform>;
  /** 声明该变换读取的输入字段名，参与严格模型校验 */
  inputFields?: (operation: TTransform, context: DataTransformSemanticContext) => Array<string>;
  /** 声明该变换对字段模型的完整影响；无确定类型证据的输出可省略字段 `type` */
  outputModel: (operation: TTransform, context: DataTransformSemanticContext) => DataTransformOutputModel;
  /** 校验字段模型与参数之间的领域约束，不满足时抛出 `RetikzDataError` */
  assert?: (operation: TTransform, context: DataTransformSemanticContext) => void;
  /** 声明当前操作使用的归约、行选择或回归算子 */
  operators?: (operation: TTransform, context: DataTransformSemanticContext) => Array<DataTransformOperator>;
};

/**
 * 调用 `defineDataTransform` 时传入的变换作者配置
 * @description 只需提供 `kind` 与参数 `paramsSchema`，完整 `{ kind, params }` schema 会由统一工厂自动组装
 * @template TKind 变换操作的固定注册名称
 * @template TParamsSchema 参数对象的输入与解析契约，决定回调中 `params` 的类型
 */
export type InputDataTransformDefinition<
  TKind extends string,
  TParamsSchema extends ZodType<Record<string, JsonValue>, Record<string, JsonValue>>,
> = Omit<DataTransformDefinition<{ kind: TKind; params: output<TParamsSchema> }>, 'kind' | 'schema'> & {
  /** 变换注册名称 */
  kind: TKind;
  /** 变换参数的持久化 schema，可包含默认值及跨字段约束 */
  paramsSchema: TParamsSchema;
};

/** 组合变换的 `kind` 判别字段与必填参数 Schema，供内置及自定义变换共用同一严格对象外壳 */
export const createTransformSchema = <
  const TKind extends string,
  TParamsSchema extends ZodType<Record<string, JsonValue>, Record<string, JsonValue>>,
>(
  kind: TKind,
  paramsSchema: TParamsSchema,
) =>
  strictObject({
    kind: literal(kind).describe('Transform operation discriminator'),
    params: paramsSchema,
  });

/**
 * 组装数据变换语义定义，自动构建 `{ kind, params }` schema 并保留参数类型关联
 * @template TKind 变换操作的固定注册名称
 * @template TParamsSchema 参数对象的输入与解析契约，决定回调中 `params` 的类型
 * @param definition 名称、参数 schema 与字段语义回调；不会自动注册
 * @returns 带完整操作 schema 的 `DataTransformDefinition`
 * @example
 * ```ts
 * import { z } from 'zod';
 * import { defineDataTransform, FieldMeasurementType } from '@retikz/data';
 *
 * const doubleField = defineDataTransform({
 *   kind: 'double',
 *   paramsSchema: z.strictObject({ field: z.string(), as: z.string() }),
 *   inputFields: op => [op.params.field],
 *   outputModel: op => ({
 *     kind: 'preserve',
 *     outputs: [{ field: op.params.as, type: FieldMeasurementType.Continuous }],
 *   }),
 * });
 * ```
 */
export const defineDataTransform = <
  const TKind extends string,
  TParamsSchema extends ZodType<Record<string, JsonValue>, Record<string, JsonValue>>,
>(
  definition: InputDataTransformDefinition<TKind, TParamsSchema>,
) => {
  const { kind, paramsSchema, ...semantics } = definition;
  return { kind, ...semantics, schema: createTransformSchema(kind, paramsSchema) };
};

/**
 * 注册表存放异构变换定义时使用的擦除类型
 * @description 调用语义回调前必须先用对应 `schema` 解析操作参数
 */
export type AnyDataTransformDefinition = {
  /** 变换操作的唯一注册名称 */
  kind: string;
  /** 用于解析变换参数的完整 schema */
  schema: ZodType<IRDataTransform>;
  /** 声明读取的输入字段；调用前须用 `schema` 解析参数 */
  inputFields?: (operation: never, context: DataTransformSemanticContext) => Array<string>;
  /** 声明对字段模型的完整影响；调用前须用 `schema` 解析参数 */
  outputModel: (operation: never, context: DataTransformSemanticContext) => DataTransformOutputModel;
  /** 校验字段模型与参数的领域约束；调用前须用 `schema` 解析参数 */
  assert?: (operation: never, context: DataTransformSemanticContext) => void;
  /** 声明使用的子算子；调用前须用 `schema` 解析参数 */
  operators?: (operation: never, context: DataTransformSemanticContext) => Array<DataTransformOperator>;
};

/**
 * 数据变换的独立计算实现
 * @template TTransform schema 校验后用于字段分析、子算子声明和执行的数据变换类型
 * @template TResult 变换计算返回的数据行数组或其 Promise 类型
 */
export type DataTransformImplementation<
  TTransform extends IRDataTransform = IRDataTransform,
  TResult extends Awaitable<Array<DataRecord>> = Awaitable<Array<DataRecord>>,
> = Readonly<{
  /** 关联的变换语义定义 */
  definition: DataTransformDefinition<TTransform>;
  /** 对规范化数据行执行变换，不修改操作声明对象 */
  apply: (rows: Array<DataRecord>, operation: TTransform, context: DataTransformContext) => TResult;
}>;

/**
 * 定义数据变换的计算实现，保留语义定义与 `apply` 参数之间的类型关联
 * @template TTransform schema 校验后用于字段分析、子算子声明和执行的数据变换类型
 * @template TResult 变换计算返回的数据行数组或其 Promise 类型
 * @param implementation 变换计算实现；不会自动注册
 * @returns 原样返回传入的实现对象
 */
export const defineDataTransformImplementation = <
  TTransform extends IRDataTransform,
  TResult extends Awaitable<Array<DataRecord>>,
>(
  implementation: DataTransformImplementation<TTransform, TResult>,
): DataTransformImplementation<TTransform, TResult> => implementation;

/**
 * 注册表存放异构变换计算实现时使用的类型
 * @template TResult `apply` 回调的返回类型，默认允许同步或异步
 */
export type AnyDataTransformImplementation<
  TResult extends Awaitable<Array<DataRecord>> = Awaitable<Array<DataRecord>>,
> = Readonly<{
  /** 关联的变换语义定义 */
  definition: AnyDataTransformDefinition;
  /** 对已解析参数执行变换计算 */
  apply: (rows: Array<DataRecord>, operation: never, context: DataTransformContext) => TResult;
}>;
