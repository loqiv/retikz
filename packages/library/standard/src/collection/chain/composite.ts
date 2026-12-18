import type { CompositeDefinition, CoreDependencyProvider } from '@retikz/core';
import { defineComposite } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';

import { STANDARD_NAMESPACE, StandardType } from '../../_shared';
import { composeCells } from '../_cell';
import type { CellOutput } from '../_cell';
import { prepareChain, layoutChain } from './pipeline';
import type { ChainStructure } from './pipeline';
import { ChainSchema } from './schema';
import type { IRChain } from './schema';

/** 链式复合组件的定义对象，用于向核心编译器注册 `standard:chain` 的 schema 校验与编译逻辑 */
export const chainDefinition: CompositeDefinition<
  IRChain,
  ChainStructure,
  CellOutput,
  typeof STANDARD_NAMESPACE,
  typeof StandardType.Chain
> = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardType.Chain,
  schema: ChainSchema,
  prepare: prepareChain,
  layout: layoutChain,
  compose: composeCells,
});

/**
 * 创建类型化的链式结构 IR 对象，按原样保留调用方声明的稀疏字段
 * @param input 完整的链式结构声明，需包含 `namespace`、`type` 以及 `items`、`data` 或 `skeleton` 三种内容来源之一
 * @returns 输入对象的浅拷贝；嵌套属性与原输入共享引用，校验与默认值补齐留待编译阶段执行
 */
export const createChain = (input: IRChain): IRChain => ({ ...input });

/** 链式复合组件的按需依赖提供者，供能力解析器自动注册 `standard:chain` 及其单元格裁剪所需的路径裁剪扩展 */
export const chainProvider: CoreDependencyProvider = {
  key: { capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardType.Chain },
  dependencies: [pathClipProvider.key],
  makeDefinition: () => chainDefinition,
};
