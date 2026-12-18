import type { CompositeArtifactOf, CompositeDefinition, CoreDependencyProvider } from '@retikz/core';
import { defineComposite } from '@retikz/core';

import { LAYOUT_NAMESPACE, LayoutType, createLayoutCompositeProvider } from '../_layout';
import { prepareGrid, layoutGrid, composeGrid } from './pipeline';
import type { GridLayoutOutput, GridStructure } from './pipeline';
import { GridLayoutArtifactSchema, GridLayoutSchema } from './schema';
import type { GridLayoutArtifact, IRGridLayout } from './schema';

/** 调用 `createGridLayout` 创建网格布局输入时接受的作者配置，省略由工厂自动填充的命名空间与类型字段 */
export type InputGridLayoutConfig = Omit<IRGridLayout, 'namespace' | 'type'>;

/** 网格布局在核心编译管线中的复合节点定义，关联输入校验模式、编译函数与产物校验模式 */
export const gridLayoutDefinition: CompositeDefinition<
  IRGridLayout,
  GridStructure,
  GridLayoutOutput,
  typeof LAYOUT_NAMESPACE,
  typeof LayoutType.Grid,
  GridLayoutArtifact
> = defineComposite({
  namespace: LAYOUT_NAMESPACE,
  type: LayoutType.Grid,
  schema: GridLayoutSchema,
  prepare: prepareGrid,
  layout: layoutGrid,
  compose: composeGrid,
  artifactSchema: GridLayoutArtifactSchema,
});

/** 从 `gridLayoutDefinition` 推导出的网格布局完整编译产物封装类型 */
export type GridLayoutCompileArtifact = CompositeArtifactOf<typeof gridLayoutDefinition>;

/**
 * 创建网格布局的可持久化输入节点，保留作者省略的字段与简写形式
 * @description 未填写的可选字段会在后续校验与解析阶段补齐默认值
 * @param input 网格容器及子项配置
 * @returns 附带布局命名空间与 `grid` 类型标识的网格布局输入对象
 */
export const createGridLayout = (input: InputGridLayoutConfig): IRGridLayout => ({
  namespace: LAYOUT_NAMESPACE,
  type: LayoutType.Grid,
  ...input,
});

/** 用于向核心编译器注册网格布局复合节点的依赖提供者 */
export const gridLayoutProvider: CoreDependencyProvider = createLayoutCompositeProvider(gridLayoutDefinition);
