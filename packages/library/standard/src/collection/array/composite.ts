import type { CompositeDefinition, CoreDependencyProvider, CoreProviderContribution } from '@retikz/core';
import { defineComposite } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';

import { STANDARD_NAMESPACE } from '../../_shared';
import { composeCells } from '../_cell';
import type { CellLayoutOutput } from '../_cell';
import { StandardCollectionType } from '../constants';
import { prepareArray, layoutArray } from './pipeline';
import type { CanonicalArray } from './resolve';
import { ArraySchema } from './schema';
import type { IRArray } from './schema';

/** 调用 `createArray` 创建数组时的输入配置，省略固定的 `namespace` 与 `type` 标识字段 */
export type InputArrayConfig = IRArray extends infer TItem
  ? TItem extends unknown
    ? Omit<TItem, 'namespace' | 'type'>
    : never
  : never;

/** 数组复合组件的定义对象，用于向核心编译器注册 `standard:array` 的 schema 校验与编译逻辑 */
export const arrayDefinition: CompositeDefinition<
  IRArray,
  CanonicalArray,
  CellLayoutOutput,
  typeof STANDARD_NAMESPACE,
  typeof StandardCollectionType.Array
> = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Array,
  schema: ArraySchema,
  prepare: prepareArray,
  layout: layoutArray,
  compose: composeCells,
});

/**
 * 创建类型化的数组 IR 对象，自动补齐 `namespace` 与 `type` 并保留调用方声明的稀疏字段
 * @param input 除命名空间与节点类型外的数组声明，需包含 `items`、`data` 或 `skeleton` 三种内容来源之一
 * @returns 完整的数组 IR 对象；嵌套属性与原输入共享引用，校验与默认值补齐留待编译阶段执行
 */
export const createArray = (input: InputArrayConfig): IRArray => ({
  ...input,
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Array,
});

/** 数组复合组件的按需依赖提供者，供能力解析器自动注册 `standard:array` 及其单元格裁剪所需的路径裁剪扩展 */
export const arrayProvider: CoreDependencyProvider = {
  key: { capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardCollectionType.Array },
  dependencies: [pathClipProvider.key],
  makeDefinition: () => arrayDefinition,
};

/** 数组复合组件的完整能力贡献，包含数组自身及其依赖的路径裁剪提供者 */
export const arrayProviderContribution: CoreProviderContribution = Object.freeze({
  roots: Object.freeze([arrayProvider.key]),
  providers: Object.freeze([arrayProvider, pathClipProvider]),
});
