import type { Awaitable } from '@retikz/foundation';
import type { ZodType } from 'zod';

import type { DataRecord } from '../../_shared';
import type { IRDataSelectorOperation } from './schema';

/** 行选择器的单条选中结果 */
export type RowSelection = {
  /** 被选中的原始数据行 */
  row: DataRecord;
  /** 可选的一基排名；`select` 变换配置 `rankAs` 时会写入输出行 */
  rank?: number;
};

/**
 * 行选择器的运行时定义
 * @description 可用于 `select` 变换及显式支持的宿主变换；`annotate` 变换仅支持内置单行选择器子集。定义对象仅在运行时注册，不进入 JSON IR
 * @template TOperation schema 解析后用于字段分析与选择的参数类型
 * @template TKind 行选择器的唯一注册名称
 */
export type DataSelectorDefinition<TOperation = IRDataSelectorOperation, TKind extends string = string> = {
  /** 选择器操作唯一注册键，须与 `schema` 声明的 `kind` 字面量一致 */
  kind: TKind;
  /** 选择器操作 schema，输入必须满足 JSON 契约且包含与 `kind` 一致的字面量判别字段 */
  schema: ZodType<TOperation, IRDataSelectorOperation & { kind: NoInfer<TKind> }>;
  /** 声明该选择器读取的源字段名，参与严格模型校验 */
  inputFields?: (operation: TOperation) => Array<string>;
};

/**
 * 注册表存放异构行选择器定义时使用的擦除类型
 * @description 调用 `inputFields` 前必须先用对应 `schema` 解析参数
 */
export type AnyDataSelectorDefinition = {
  /** 选择器操作唯一注册键 */
  kind: string;
  /** 用于解析具体选择器参数的 schema */
  schema: ZodType;
  /** 列出选择器读取的输入字段；调用前须用 `schema` 解析参数 */
  inputFields?: (operation: never) => Array<string>;
};

/** 经语义解析并绑定定义的单个行选择算子 */
export type DataSelectorOperator = Readonly<{
  /** 数据变换算子类别 */
  type: 'selector';
  /** 经 Schema 精确解析后的行选择操作声明 */
  operation: IRDataSelectorOperation;
  /** 命中的行选择语义定义 */
  definition: AnyDataSelectorDefinition;
}>;

/**
 * 行选择器的计算实现
 * @template TOperation schema 解析后传给 `select` 的参数类型
 * @template TResult 选中结果数组或其 Promise 类型
 */
export type DataSelectorImplementation<
  TOperation = IRDataSelectorOperation,
  TResult extends Awaitable<Array<RowSelection>> = Awaitable<Array<RowSelection>>,
> = Readonly<{
  /** 关联的行选择器语义定义 */
  definition: DataSelectorDefinition<TOperation>;
  /** 从当前分组候选行中筛选出目标行及可选一基排名 */
  select: (rows: Array<DataRecord>, operation: TOperation) => TResult;
}>;

/**
 * 注册表存放异构行选择器实现时使用的类型
 * @template TResult `select` 回调的返回类型，默认允许同步或异步
 */
export type AnyDataSelectorImplementation<
  TResult extends Awaitable<Array<RowSelection>> = Awaitable<Array<RowSelection>>,
> = Readonly<{
  /** 关联的行选择器语义定义 */
  definition: AnyDataSelectorDefinition;
  /** 对已解析参数执行行选择 */
  select: (rows: Array<DataRecord>, operation: never) => TResult;
}>;

/**
 * 定义一个行选择器，保留 `kind`、schema 与输入字段声明之间的类型关联
 * @template TKind 行选择器的唯一注册名称
 * @template TOperation schema 解析后用于字段分析与选择的参数类型
 * @param definition 选择器定义对象；不会自动注册
 * @returns 原样返回传入的定义对象
 */
export const defineDataSelector = <const TKind extends string, TOperation>(
  definition: DataSelectorDefinition<TOperation, TKind>,
): DataSelectorDefinition<TOperation, TKind> => definition;

/**
 * 定义行选择器的计算实现，保留语义定义与 `select` 参数的类型关联
 * @template TOperation schema 解析后传给 `select` 的参数类型
 * @template TResult 选中结果数组或其 Promise 类型
 * @param implementation 选择器计算实现；不会自动注册
 * @returns 原样返回传入的实现对象
 */
export const defineDataSelectorImplementation = <TOperation, TResult extends Awaitable<Array<RowSelection>>>(
  implementation: DataSelectorImplementation<TOperation, TResult>,
): DataSelectorImplementation<TOperation, TResult> => implementation;
