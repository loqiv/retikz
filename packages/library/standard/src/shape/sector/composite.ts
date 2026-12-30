import { defineComposite } from '@retikz/core';
import type { CoreDependencyProvider } from '@retikz/core';

import { STANDARD_NAMESPACE } from '../../_shared';
import { layoutSingleChild, composeSingleChild } from '../../_shared/child';
import { StandardShapeType } from '../_shared';
import type { InputShapeConfig } from '../_shared';
import { lowerSector } from './pipeline';
import { SectorSchema } from './schema';
import type { IRSector } from './schema';

/** 扇形（`standard:sector`）的 Core 复合图形定义，负责按 `SectorSchema` 校验输入并编译为单一路径 */
export const sectorDefinition = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardShapeType.Sector,
  schema: SectorSchema,
  prepare: (source: IRSector, context) => context.getOrCreateChild('body', () => lowerSector(source)),
  layout: layoutSingleChild,
  compose: composeSingleChild,
});

/**
 * 构造带有 `standard` 命名空间与 `'sector'` 类型标记的扇形 IR
 * @param input 省略 `namespace` 与 `type` 的扇形几何与路径属性
 * @returns 可直接用于 Core 编译的 `IRSector` 对象
 */
export const createSector = (input: InputShapeConfig<IRSector>): IRSector => ({
  ...input,
  namespace: STANDARD_NAMESPACE,
  type: StandardShapeType.Sector,
});

/** 扇形复合能力的按需依赖提供者，供 Core 编译注册表按 `standard:sector` 键延迟加载 `sectorDefinition` */
export const sectorProvider: CoreDependencyProvider = Object.freeze({
  key: Object.freeze({ capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardShapeType.Sector }),
  makeDefinition: () => sectorDefinition,
});
