import { defineComposite } from '@retikz/core';
import type { CompositeDefinition, CoreDependencyProvider, CoreProviderContribution } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';

import { STANDARD_NAMESPACE } from '../../_shared';
import { composeCells } from '../_cell';
import { StandardCollectionType } from '../constants';
import { prepareQueue, layoutQueue } from './pipeline';
import { QueueSchema } from './schema';
import type { IRQueue } from './schema';

/** 调用 `createQueue` 创建队列时的输入配置，省略固定的 `namespace` 与 `type` 标识字段 */
export type InputQueueConfig = IRQueue extends infer TItem
  ? TItem extends unknown
    ? Omit<TItem, 'namespace' | 'type'>
    : never
  : never;

/** 队列（Queue）复合组件的注册定义，关联 `QueueSchema` 输入校验与线性队列布局编译流程 */
export const queueDefinition: CompositeDefinition<
  IRQueue,
  ReturnType<typeof prepareQueue>,
  Parameters<typeof composeCells>[1]['outputInput']
> = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Queue,
  schema: QueueSchema,
  prepare: prepareQueue,
  layout: layoutQueue,
  compose: composeCells,
});

/**
 * 创建队列组件声明对象的类型辅助函数，自动补齐 `namespace` 与 `type` 并保留原始声明字段与队首到队尾顺序
 * @param input 除命名空间与节点类型外的队列声明，需包含 `items`、`data`、`skeleton` 三者之一
 * @returns 完整的队列声明对象，嵌套字段与输入共享引用，不在此阶段执行校验或填充默认值
 */
export const createQueue = (input: InputQueueConfig): IRQueue => ({
  ...input,
  namespace: STANDARD_NAMESPACE,
  type: StandardCollectionType.Queue,
});

/** 队列复合组件的依赖提供者，供宿主按需注册队列定义及其单元格裁切所需的路径裁切扩展 */
export const queueProvider: CoreDependencyProvider = {
  key: { capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardCollectionType.Queue },
  dependencies: [pathClipProvider.key],
  makeDefinition: () => queueDefinition,
};

/** 队列复合组件的完整能力贡献，包含队列自身及其依赖的路径裁剪提供者 */
export const queueProviderContribution: CoreProviderContribution = Object.freeze({
  roots: Object.freeze([queueProvider.key]),
  providers: Object.freeze([queueProvider, pathClipProvider]),
});
