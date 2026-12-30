import type { CompositeDefinition, CoreDependencyProvider, CoreProviderContribution } from '@retikz/core';
import { defineComposite } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';

import { STANDARD_NAMESPACE } from '../../_shared';
import { composeCells } from '../_cell';
import type { CellLayoutOutput } from '../_cell';
import { StandardCollectionType } from '../constants';
import { prepareChain, layoutChain } from './pipeline';
import type { ChainStructure } from './pipeline';
import { ChainSchema } from './schema';
import type { IRChain } from './schema';

/** 调用 `createChain` 创建链式结构时的输入配置，省略固定的 `namespace` 与 `type` 标识字段 */
export type InputChainConfig = IRChain extends infer TItem
  ? TItem extends unknown
    ? Omit<TItem, 'namespace' | 'type'>
    : never
  : never;

/** 链式复合组件的定义对象，用于向核心编译器注册 `standard:chain` 的 schema 校验与编译逻辑 */
export const chainDefinition: CompositeDefinition<
  IRChain,
  ChainStructure,
  CellLayoutOutput,
  typeof STANDARD_NAMESPACE,
  typeof StandardCollectionType.Chain
> = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Chain,
  schema: ChainSchema,
  prepare: prepareChain,
  layout: layoutChain,
  compose: composeCells,
});

/**
 * 创建类型化的链式结构 IR 对象，自动补齐 `namespace` 与 `type` 并保留调用方声明的稀疏字段
 * @param input 除命名空间与节点类型外的链式结构声明，需包含 `items`、`data` 或 `skeleton` 三种内容来源之一
 * @returns 完整的链式结构 IR 对象；嵌套属性与原输入共享引用，校验与默认值补齐留待编译阶段执行
 */
export const createChain = (input: InputChainConfig): IRChain => ({
  ...input,
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Chain,
});

/** 链式复合组件的按需依赖提供者，供能力解析器自动注册 `standard:chain` 及其单元格裁剪所需的路径裁剪扩展 */
export const chainProvider: CoreDependencyProvider = {
  key: { capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardCollectionType.Chain },
  dependencies: [pathClipProvider.key],
  makeDefinition: () => chainDefinition,
};

/** 链式复合组件的完整能力贡献，包含链式组件自身及其依赖的路径裁剪提供者 */
export const chainProviderContribution: CoreProviderContribution = Object.freeze({
  roots: Object.freeze([chainProvider.key]),
  providers: Object.freeze([chainProvider, pathClipProvider]),
});
