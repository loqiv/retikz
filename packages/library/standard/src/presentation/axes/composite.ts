import type {
  CompositeDefinition,
  CompositeChildHandle,
  LayoutChildHandle,
  CoreDependencyProvider,
} from '@retikz/core';
import { defineComposite } from '@retikz/core';

import { STANDARD_NAMESPACE } from '../../_shared';
import { layoutSingleChild, composeSingleChild } from '../../_shared/child';
import { StandardPresentationType } from '../_shared/constants';
import { lowerAxes } from './pipeline';
import { AxesSchema } from './schema';
import type { IRAxes } from './schema';

/** 创建坐标轴复合图元时的作者输入类型，省略固定的 `namespace` 与 `type` 标识字段 */
export type InputAxesConfig = Omit<IRAxes, 'namespace' | 'type'>;

/** 坐标轴复合图元的核心能力定义，关联校验模式与下沉编译入口 */
export const axesDefinition = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardPresentationType.Axes,
  schema: AxesSchema,
  prepare: (axes, context) => context.getOrCreateChild('body', () => lowerAxes(axes)),
  layout: layoutSingleChild,
  compose: composeSingleChild,
} satisfies CompositeDefinition<
  IRAxes,
  CompositeChildHandle,
  LayoutChildHandle,
  typeof STANDARD_NAMESPACE,
  typeof StandardPresentationType.Axes
>);

/**
 * 构造持久化的坐标轴复合图元
 * @param input 坐标轴的原点、双轴及作用域配置
 * @returns 附带标准命名空间与 `'axes'` 类型标识的坐标轴复合图元
 */
export const createAxes = (input: InputAxesConfig): IRAxes => ({
  namespace: STANDARD_NAMESPACE,
  type: StandardPresentationType.Axes,
  ...input,
});

/** 向核心编译管线注册坐标轴复合图元的依赖提供器 */
export const axesProvider: CoreDependencyProvider = Object.freeze({
  key: Object.freeze({ capability: 'composite', namespace: axesDefinition.namespace, type: axesDefinition.type }),
  makeDefinition: () => axesDefinition,
});
