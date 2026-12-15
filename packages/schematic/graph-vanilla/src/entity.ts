import { createEntity, entityProviderKey } from '@retikz/graph';
import type { InputEmbedAdapter } from '@retikz/vanilla';

import { ENTITY_EMBED_KIND } from './constants';
import { createGraphInputEmbed } from './input-embed';
import type { InputEntity, WithoutInputType } from './normalize';
import { createGraphProviderDependencies } from './providers';

/** `entity()` 接收的实体配置项 */
export type EntityOptions = WithoutInputType<InputEntity>;

/** 将 Vanilla 实体嵌入节点转换为 Graph 实体 IR 并声明依赖的适配器 */
export const entityInputEmbedAdapter: InputEmbedAdapter<EntityOptions> = {
  kind: ENTITY_EMBED_KIND,
  lower: props => ({
    node: createEntity(props),
    providerDependencies: createGraphProviderDependencies(entityProviderKey),
  }),
};

/**
 * 创建 Graph 实体嵌入节点，用于嵌入 Vanilla 场景或 Graph 容器中
 * @param input 实体属性配置；使用自定义角色、子类型或谓词时，需在外层 `graph()` 中注册对应定义
 * @returns 可供 Vanilla 场景消费的嵌入节点
 */
export const entity = (input: EntityOptions) => createGraphInputEmbed(entityInputEmbedAdapter, input, input.id);
