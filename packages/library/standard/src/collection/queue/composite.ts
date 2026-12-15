import { defineComposite } from '@retikz/core';
import type { CompositeDefinition, CoreDependencyProvider } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import type { output as ZodOutput } from 'zod';

import { STANDARD_NAMESPACE, StandardType } from '../../_shared';
import { compileQueue } from './pipeline';
import { QueueSchema } from './schema';
import type { IRQueue } from './schema';

/** 队列（Queue）复合组件的注册定义，关联 `QueueSchema` 输入校验与线性队列布局编译流程 */
export const queueDefinition: CompositeDefinition<
  ZodOutput<typeof QueueSchema>,
  typeof STANDARD_NAMESPACE,
  typeof StandardType.Queue
> = defineComposite<typeof STANDARD_NAMESPACE, typeof StandardType.Queue, ZodOutput<typeof QueueSchema>>({
  namespace: STANDARD_NAMESPACE,
  type: StandardType.Queue,
  schema: QueueSchema,
  compile: compileQueue,
});

/**
 * 创建队列组件声明对象的类型辅助函数，返回输入的浅拷贝以保留原始声明字段与队首到队尾顺序
 * @param input 队列组件的声明对象，需包含 `namespace`、`type` 以及 `items`、`data`、`skeleton` 三者之一
 * @returns 浅拷贝后的队列声明对象，嵌套字段与输入共享引用，不在此阶段执行校验或填充默认值
 */
export const createQueue = (input: IRQueue): IRQueue => ({ ...input });

/** 队列复合组件的依赖提供者，供宿主按需注册队列定义及其单元格裁切所需的路径裁切扩展 */
export const queueProvider: CoreDependencyProvider = {
  key: { capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardType.Queue },
  dependencies: [pathClipProvider.key],
  makeDefinition: () => queueDefinition,
};
