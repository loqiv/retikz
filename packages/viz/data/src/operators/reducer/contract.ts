import type { ZodType } from 'zod';

import type { DataRecord } from '../../shared';
import type { DataTransformOutputDescriptor, TransformContext } from '../../transform';
import type { IRDataReducerOperation } from './schema';

/**
 * 统计归约算子的运行时定义
 * @description 声明归约参数校验、依赖的输入字段与输出字段模型；定义对象仅在运行时注册使用，JSON IR 中只保存 `IRDataReducerOperation`
 * @template TOperation schema 解析后用于字段分析与计算的归约参数类型
 * @template TKind 归约操作的唯一注册名称
 */
export type StatisticsReducerDefinition<TOperation = IRDataReducerOperation, TKind extends string = string> = {
  /** 归约操作唯一注册键，须与 `schema` 声明的 `kind` 字面量一致 */
  kind: TKind;
  /** 归约操作 schema，输入必须满足 JSON 契约且包含与 `kind` 一致的字面量判别字段 */
  schema: ZodType<TOperation, IRDataReducerOperation & { kind: NoInfer<TKind> }>;
  /** 声明该归约读取的源字段名，参与严格模型校验 */
  inputFields?: (operation: TOperation) => Array<string>;
  /** 声明该归约产出的全部输出字段及其类型；无确定类型或非标量输出可省略 `type` */
  outputs: (operation: TOperation) => Array<DataTransformOutputDescriptor>;
};

/**
 * 定义一个统计归约算子，保留 `kind`、schema、输入字段与输出声明之间的类型关联
 * @template TKind 归约操作的唯一注册名称
 * @template TOperation schema 解析后用于字段分析与计算的归约参数类型
 * @param definition 归约定义对象；不会自动注册
 * @returns 原样返回传入的定义对象
 */
export const defineStatisticsReducer = <const TKind extends string, TOperation>(
  definition: StatisticsReducerDefinition<TOperation, TKind>,
): StatisticsReducerDefinition<TOperation, TKind> => definition;

/**
 * 注册表存放异构统计归约定义时使用的擦除类型
 * @description 调用 `inputFields` 或 `outputs` 前必须先用对应 `schema` 解析参数
 */
export type AnyStatisticsReducerDefinition = {
  /** 归约操作唯一注册键 */
  kind: string;
  /** 用于解析具体归约参数的 schema */
  schema: ZodType;
  /** 列出归约读取的输入字段；调用前须用 `schema` 解析参数 */
  inputFields?: (operation: never) => Array<string>;
  /** 声明归约产出的全部字段及其类型；调用前须用 `schema` 解析参数 */
  outputs: (operation: never) => Array<DataTransformOutputDescriptor>;
};

/**
 * 统计归约算子的计算实现
 * @template TOperation schema 解析后传给 `reduce` 的参数类型
 * @template TResult 归约结果记录或其 Promise 类型
 */
export type StatisticsReducerImplementation<
  TOperation = IRDataReducerOperation,
  TResult extends DataRecord | Promise<DataRecord> = DataRecord | Promise<DataRecord>,
> = Readonly<{
  /** 关联的统计归约语义定义 */
  definition: StatisticsReducerDefinition<TOperation>;
  /** 对当前分组的数据行执行归约，返回包含声明输出字段的记录 */
  reduce: (rows: Array<DataRecord>, operation: TOperation, context: TransformContext) => TResult;
}>;

/**
 * 定义统计归约的计算实现，保留语义定义与 `reduce` 参数的类型关联
 * @template TOperation schema 解析后传给 `reduce` 的参数类型
 * @template TResult 归约结果记录或其 Promise 类型
 * @param implementation 归约计算实现；不会自动注册
 * @returns 原样返回传入的实现对象
 */
export const defineStatisticsReducerImplementation = <TOperation, TResult extends DataRecord | Promise<DataRecord>>(
  implementation: StatisticsReducerImplementation<TOperation, TResult>,
): StatisticsReducerImplementation<TOperation, TResult> => implementation;

/**
 * 注册表存放异构统计归约实现时使用的类型
 * @template TResult `reduce` 回调的返回类型，默认允许同步或异步
 */
export type AnyStatisticsReducerImplementation<
  TResult extends DataRecord | Promise<DataRecord> = DataRecord | Promise<DataRecord>,
> = Readonly<{
  /** 关联的统计归约语义定义 */
  definition: AnyStatisticsReducerDefinition;
  /** 对已解析参数执行归约计算 */
  reduce: (rows: Array<DataRecord>, operation: never, context: TransformContext) => TResult;
}>;

/** 仅允许同步返回的统计归约计算实现 */
export type AnySynchronousStatisticsReducerImplementation = AnyStatisticsReducerImplementation<DataRecord>;
