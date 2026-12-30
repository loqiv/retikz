import { defineComposite } from '@retikz/core';
import type { CoreDependencyProvider } from '@retikz/core';

import { STANDARD_NAMESPACE } from '../../_shared';
import { layoutSingleChild, composeSingleChild } from '../../_shared/child';
import { StandardShapeType } from '../_shared';
import type { InputShapeConfig } from '../_shared';
import { lowerPolygon } from './pipeline';
import { PolygonSchema } from './schema';
import type { IRPolygon } from './schema';

/** 正多边形（`standard:polygon`）的 Core 复合图形定义，负责按 `PolygonSchema` 校验输入并编译为单一闭合路径 */
export const polygonDefinition = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardShapeType.Polygon,
  schema: PolygonSchema,
  prepare: (source: IRPolygon, context) => context.getOrCreateChild('body', () => lowerPolygon(source)),
  layout: layoutSingleChild,
  compose: composeSingleChild,
});

/**
 * 构造带有 `standard` 命名空间与 `'polygon'` 类型标记的正多边形 IR
 * @param input 省略 `namespace` 与 `type` 的正多边形几何与路径属性
 * @returns 可直接用于 Core 编译的 `IRPolygon` 对象
 */
export const createPolygon = (input: InputShapeConfig<IRPolygon>): IRPolygon => ({
  ...input,
  namespace: STANDARD_NAMESPACE,
  type: StandardShapeType.Polygon,
});

/** 正多边形复合能力的按需依赖提供者，供 Core 编译注册表按 `standard:polygon` 键延迟加载 `polygonDefinition` */
export const polygonProvider: CoreDependencyProvider = Object.freeze({
  key: Object.freeze({ capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardShapeType.Polygon }),
  makeDefinition: () => polygonDefinition,
});
