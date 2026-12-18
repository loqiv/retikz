import type { CompositeArtifactOf, CompositeDefinition, CoreDependencyProvider } from '@retikz/core';
import { defineComposite } from '@retikz/core';

import { LAYOUT_NAMESPACE, LayoutType, createLayoutCompositeProvider } from '../_layout';
import { prepareOverlay, layoutOverlay, composeOverlay } from './pipeline';
import type { OverlayLayoutOutput, OverlayStructure } from './pipeline';
import { OverlayLayoutArtifactSchema, OverlayLayoutSchema } from './schema';
import type { IROverlayLayout, OverlayLayoutArtifact } from './schema';

/** 调用 `createOverlayLayout` 创建叠放布局输入时接受的作者配置，省略由工厂自动填充的命名空间与类型字段 */
export type InputOverlayLayoutConfig = Omit<IROverlayLayout, 'namespace' | 'type'>;

/** 叠放布局在核心编译管线中的复合节点定义，关联输入校验模式、编译函数与产物校验模式 */
export const overlayLayoutDefinition: CompositeDefinition<
  IROverlayLayout,
  OverlayStructure,
  OverlayLayoutOutput,
  typeof LAYOUT_NAMESPACE,
  typeof LayoutType.Overlay,
  OverlayLayoutArtifact
> = defineComposite({
  namespace: LAYOUT_NAMESPACE,
  type: LayoutType.Overlay,
  schema: OverlayLayoutSchema,
  prepare: prepareOverlay,
  layout: layoutOverlay,
  compose: composeOverlay,
  artifactSchema: OverlayLayoutArtifactSchema,
});

/** 从 `overlayLayoutDefinition` 推导出的叠放布局完整编译产物封装类型 */
export type OverlayLayoutCompileArtifact = CompositeArtifactOf<typeof overlayLayoutDefinition>;

/**
 * 创建叠放布局的可持久化输入节点，保留作者省略的字段与简写形式
 * @description 未填写的可选字段会在后续校验与解析阶段补齐默认值
 * @param input 叠放容器及子项配置
 * @returns 附带布局命名空间与 `overlay` 类型标识的叠放布局输入对象
 */
export const createOverlayLayout = (input: InputOverlayLayoutConfig): IROverlayLayout => ({
  namespace: LAYOUT_NAMESPACE,
  type: LayoutType.Overlay,
  ...input,
});

/** 用于向核心编译器注册叠放布局复合节点的依赖提供者 */
export const overlayLayoutProvider: CoreDependencyProvider = createLayoutCompositeProvider(overlayLayoutDefinition);
