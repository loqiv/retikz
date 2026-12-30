import type { IRChild } from '@retikz/core';
import type { IRDataScalarValue } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { ZodType } from 'zod';

import type { IRTableCellStyle } from '../../schemas';
import type { DeepReadonly } from '../../shared';
import type { TableCellContext } from '../model';

/** 单元格呈现器接收的只读输入 */
export type InputCellPresentation = Readonly<{
  /** 格式化前的原始标量值 */
  rawValue: IRDataScalarValue;
  /** 格式化后供展示的标量值 */
  value: IRDataScalarValue;
  /** 当前单元格的最小只读语义上下文 */
  context: TableCellContext;
  /** 呈现阶段与布局阶段共享的最终单元格外观 */
  appearance: DeepReadonly<IRTableCellStyle>;
}>;

/**
 * 单元格呈现器的扩展定义契约
 * @template TParams 经 `paramsSchema` 校验后传入 `present` 的 JSON 参数类型，默认为 `JsonObject`
 */
export type CellPresentationDefinition<TParams extends JsonObject = JsonObject> = {
  /** 呈现器在注册表中的唯一名称 */
  name: string;
  /** 校验呈现器参数的运行时 schema */
  paramsSchema: ZodType<TParams>;
  /**
   * 将标量值转换为单元格局部坐标系下的 Core 子节点
   * @param input 标量值、单元格上下文与最终外观
   * @param params 经 `paramsSchema` 校验后的呈现参数
   * @returns 在单元格局部坐标系中编写的 Core 子节点
   */
  present: (input: InputCellPresentation, params: TParams) => IRChild;
};

/** 擦除参数泛型后的单元格呈现器定义，供注册表统一持有 */
export type AnyCellPresentationDefinition = Omit<CellPresentationDefinition, 'paramsSchema' | 'present'> & {
  /** 供异构注册表统一校验的参数 schema */
  paramsSchema: ZodType;
  /**
   * 运行时呈现函数，由注册表在 `paramsSchema` 校验后调用
   * @param input 标量值、单元格上下文与最终外观
   * @param params 经 `paramsSchema` 校验后的参数值
   * @returns 在单元格局部坐标系中编写的 Core 子节点
   */
  present: (input: InputCellPresentation, params: never) => IRChild;
};
