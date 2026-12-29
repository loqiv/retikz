import { defineComposite } from '@retikz/core';
import type { CompositeDefinition, CoreDependencyProvider, CoreProviderContribution } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';

import { STANDARD_NAMESPACE } from '../../_shared';
import { composeCells } from '../_cell';
import { StandardCollectionType } from '../constants';
import { prepareStack, layoutStack } from './pipeline';
import { StackSchema } from './schema';
import type { IRStack } from './schema';

/** 调用 `createStack` 创建栈时的输入配置，省略固定的 `namespace` 与 `type` 标识字段 */
export type InputStackConfig = IRStack extends infer TItem
  ? TItem extends unknown
    ? Omit<TItem, 'namespace' | 'type'>
    : never
  : never;

/** 栈（Stack）复合组件的注册定义，关联 `StackSchema` 输入校验与线性堆叠布局编译流程 */
export const stackDefinition: CompositeDefinition<
  IRStack,
  ReturnType<typeof prepareStack>,
  Parameters<typeof composeCells>[1]['outputInput']
> = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Stack,
  schema: StackSchema,
  prepare: prepareStack,
  layout: layoutStack,
  compose: composeCells,
});

/**
 * 创建栈组件声明对象的类型辅助函数，自动补齐 `namespace` 与 `type` 并保留原始声明字段与栈底到栈顶顺序
 * @param input 除命名空间与节点类型外的栈声明，需包含 `items`、`data`、`skeleton` 三者之一
 * @returns 完整的栈声明对象，嵌套字段与输入共享引用，不在此阶段执行校验或填充默认值
 */
export const createStack = (input: InputStackConfig): IRStack => ({
  ...input,
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Stack,
});

/** 栈复合组件的依赖提供者，供宿主按需注册栈定义及其单元格裁切所需的路径裁切扩展 */
export const stackProvider: CoreDependencyProvider = {
  key: { capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardCollectionType.Stack },
  dependencies: [pathClipProvider.key],
  makeDefinition: () => stackDefinition,
};

/** 栈复合组件的完整能力贡献，包含栈自身及其依赖的路径裁剪提供者 */
export const stackProviderContribution: CoreProviderContribution = Object.freeze({
  roots: Object.freeze([stackProvider.key]),
  providers: Object.freeze([stackProvider, pathClipProvider]),
});
