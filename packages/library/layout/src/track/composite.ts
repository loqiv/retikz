import type { CompositeArtifactOf, CompositeDefinition, CoreDependencyProvider } from '@retikz/core';
import { defineComposite } from '@retikz/core';

import { LAYOUT_NAMESPACE, LayoutType, createLayoutCompositeProvider } from '../_layout';
import { prepareTrack, layoutTrack, composeTrack } from './pipeline';
import type { TrackLayoutOutput, TrackStructure } from './pipeline';
import type { IRTrackLayout, TrackLayoutArtifact } from './schema';
import { TrackLayoutArtifactSchema, TrackLayoutSchema } from './schema';

/** 供 `createTrackLayout` 使用的输入配置，省略固定的 `namespace` 与 `type` 字段 */
export type InputTrackLayoutConfig = Omit<IRTrackLayout, 'namespace' | 'type'>;

/** 轨道布局的复合组件定义，关联输入校验 Schema、编译管线与编译产物 Schema */
export const trackLayoutDefinition: CompositeDefinition<
  IRTrackLayout,
  TrackStructure,
  TrackLayoutOutput,
  typeof LAYOUT_NAMESPACE,
  typeof LayoutType.Track,
  TrackLayoutArtifact
> = defineComposite({
  namespace: LAYOUT_NAMESPACE,
  type: LayoutType.Track,
  schema: TrackLayoutSchema,
  prepare: prepareTrack,
  layout: layoutTrack,
  compose: composeTrack,
  artifactSchema: TrackLayoutArtifactSchema,
});

/** 轨道布局经核心编译器处理后产出的完整编译产物封装类型 */
export type TrackLayoutCompileArtifact = CompositeArtifactOf<typeof trackLayoutDefinition>;

/**
 * 创建轨道布局的持久化源 IR 对象，保留调用方省略的可选字段与简写形式
 * @param input 轨道容器及多槽条目配置
 * @returns 包含布局命名空间与 `track` 类型标识的 `IRTrackLayout` 对象
 */
export const createTrackLayout = (input: InputTrackLayoutConfig): IRTrackLayout => ({
  namespace: LAYOUT_NAMESPACE,
  type: LayoutType.Track,
  ...input,
});

/** 用于向核心编译器注册轨道布局复合节点的依赖提供者 */
export const trackLayoutProvider: CoreDependencyProvider = createLayoutCompositeProvider(trackLayoutDefinition);
