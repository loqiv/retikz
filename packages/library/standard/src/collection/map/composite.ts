import type { CoreDependencyProvider, CoreProviderContribution } from '@retikz/core';
import { defineComposite } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';

import { STANDARD_NAMESPACE } from '../../_shared';
import { composeCells } from '../_cell';
import { StandardCollectionType } from '../constants';
import { prepareMap, layoutMap } from './pipeline';
import { MapSchema } from './schema';
import type { IRMap } from './schema';

/** 调用 `createMap` 创建键值映射时的输入配置，省略固定的 `namespace` 与 `type` 标识字段 */
export type InputMapConfig = IRMap extends infer TItem
  ? TItem extends unknown
    ? Omit<TItem, 'namespace' | 'type'>
    : never
  : never;

/** 键值映射复合组件的定义对象，用于向核心编译器注册 `standard:map` 的 schema 校验与编译逻辑 */
export const mapDefinition = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Map,
  schema: MapSchema,
  prepare: prepareMap,
  layout: layoutMap,
  compose: composeCells,
});

/**
 * 创建类型化的键值映射 IR 对象，自动补齐 `namespace` 与 `type` 并保留调用方声明的稀疏字段
 * @param input 除命名空间与节点类型外的键值映射声明，需包含 `entries`、`data` 或 `skeleton` 三种内容来源之一
 * @returns 完整的键值映射 IR 对象；嵌套属性与原输入共享引用，校验与默认值补齐留待编译阶段执行
 */
export const createMap = (input: InputMapConfig): IRMap => ({
  ...input,
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Map,
});

/** 键值映射复合组件的按需依赖提供者，供能力解析器自动注册 `standard:map` 及其单元格裁剪所需的路径裁剪扩展 */
export const mapProvider: CoreDependencyProvider = {
  key: { capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardCollectionType.Map },
  dependencies: [pathClipProvider.key],
  makeDefinition: () => mapDefinition,
};

/** 键值映射复合组件的完整能力贡献，包含键值映射自身及其依赖的路径裁剪提供者 */
export const mapProviderContribution: CoreProviderContribution = Object.freeze({
  roots: Object.freeze([mapProvider.key]),
  providers: Object.freeze([mapProvider, pathClipProvider]),
});
