import type { IRDataScalarValue } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { ZodType } from 'zod';

import type { TableCellContext } from '../model';

/** 单元格格式化器接收的只读输入 */
export type InputCellFormatter = Readonly<{
  /** 格式化前的原始 JSON 标量值 */
  value: IRDataScalarValue;
  /** 当前单元格的最小只读语义上下文 */
  context: TableCellContext;
}>;

/**
 * 单元格格式化器的扩展定义契约
 * @template TParams 经 `paramsSchema` 校验后传入 `format` 的 JSON 参数类型，默认为 `JsonObject`
 */
export type CellFormatterDefinition<TParams extends JsonObject = JsonObject> = {
  /** 格式化器在注册表中的唯一名称 */
  name: string;
  /** 校验格式化器参数的运行时 schema */
  paramsSchema: ZodType<TParams>;
  /**
   * 将单元格原始标量值转换为用于展示的标量值
   * @param input 原始标量值与单元格上下文
   * @param params 经 `paramsSchema` 校验后的格式化参数
   * @returns 供后续呈现器消费的标量值
   */
  format: (input: InputCellFormatter, params: TParams) => IRDataScalarValue;
};

/** 擦除参数泛型后的单元格格式化器定义，供注册表统一持有 */
export type AnyCellFormatterDefinition = Omit<CellFormatterDefinition, 'paramsSchema' | 'format'> & {
  /** 供异构注册表统一校验的参数 schema */
  paramsSchema: ZodType;
  /**
   * 运行时格式化函数，由注册表在 `paramsSchema` 校验后调用
   * @param input 原始标量值与单元格上下文
   * @param params 经 `paramsSchema` 校验后的参数值
   * @returns 供后续呈现器消费的标量值
   */
  format: (input: InputCellFormatter, params: never) => IRDataScalarValue;
};
