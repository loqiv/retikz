import { defineComposite } from '@retikz/core';
import type { AnyCompositeDefinition, CoreDependencyProvider } from '@retikz/core';

import { STANDARD_NAMESPACE } from '../_shared';
import { composeSingleChild } from '../_shared/child';
import { StandardRibbonType } from './constants';
import { layoutRibbon, prepareRibbon } from './pipeline';
import { RibbonSchema } from './schema';
import type { InputRibbonConfig, IRRibbon } from './schema';

const definition = defineComposite({
  namespace: STANDARD_NAMESPACE,
  type: StandardRibbonType.Ribbon,
  schema: RibbonSchema,
  prepare: prepareRibbon,
  layout: layoutRibbon,
  compose: composeSingleChild,
});

// prepare 与 layout 共享同一私有结构，仅在注册边界擦除该类型
/** 流带（`standard:ribbon`）的 Core 复合图形定义 */
export const ribbonDefinition: AnyCompositeDefinition & {
  readonly namespace: typeof STANDARD_NAMESPACE;
  readonly type: typeof StandardRibbonType.Ribbon;
  readonly schema: typeof RibbonSchema;
} = definition;

/**
 * 构造保留作者缺省字段的流带 IR
 * @param input 流带的骨架、断面、标签和外观配置
 * @returns 带有固定命名空间和类型标识的流带图元
 */
export const createRibbon = (input: InputRibbonConfig): IRRibbon => ({
  ...input,
  namespace: STANDARD_NAMESPACE,
  type: StandardRibbonType.Ribbon,
});

/** 按 `standard:ribbon` 注册流带复合组件的依赖提供者 */
export const ribbonProvider: CoreDependencyProvider = Object.freeze({
  key: Object.freeze({ capability: 'composite', namespace: STANDARD_NAMESPACE, type: StandardRibbonType.Ribbon }),
  makeDefinition: () => ribbonDefinition,
});
