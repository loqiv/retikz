import type { infer as ZodInfer } from 'zod';

import type { EntitySchema, IRGraph, IRGraphEntity, IRGraphRelation, IRGroup, RelationSchema } from '../schemas';
import { GRAPH_NAMESPACE, GraphType } from '../shared';

/** `createEntity` 接收的实体输入参数（省略自动填充的 `namespace` 与 `type`） */
export type EntityCreateOptions = Omit<ZodInfer<typeof EntitySchema>, 'namespace' | 'type'>;

/** `createGraph` 接收的图根输入参数（省略自动填充的 `namespace` 与 `type`） */
export type GraphCreateOptions = Omit<IRGraph, 'namespace' | 'type'>;

/** `createGroup` 接收的分组输入参数（省略自动填充的 `namespace` 与 `type`） */
export type GroupCreateOptions = Omit<IRGroup, 'namespace' | 'type'>;

/** `createRelation` 接收的关系输入参数（省略自动填充的 `namespace` 与 `type`） */
export type RelationCreateOptions = Omit<ZodInfer<typeof RelationSchema>, 'namespace' | 'type'>;

/**
 * 构造一条 Graph 实体 IR 记录
 * @param input 实体属性配置
 * @returns 带 `namespace` 与 `type` 标识的实体 IR 对象
 */
export const createEntity = (input: EntityCreateOptions): IRGraphEntity => ({
  namespace: GRAPH_NAMESPACE,
  type: GraphType.Entity,
  ...input,
});

/**
 * 构造一个 Graph 根组合节点 IR
 * @param input 图根作用域属性、局部默认配置、规则与子节点
 * @returns 带 `namespace` 与 `type` 标识的 Graph 根 IR 对象
 */
export const createGraph = (input: GraphCreateOptions): IRGraph => ({
  namespace: GRAPH_NAMESPACE,
  type: GraphType.Graph,
  ...input,
});

/**
 * 构造一个 Graph 分组组合节点 IR
 * @param input 分组外框、标题区、局部上下文与子节点配置
 * @returns 带 `namespace` 与 `type` 标识的分组 IR 对象
 */
export const createGroup = (input: GroupCreateOptions): IRGroup => ({
  namespace: GRAPH_NAMESPACE,
  type: GraphType.Group,
  ...input,
});

/**
 * 构造一条 Graph 关系 IR 记录
 * @param input 关系的端点、角色、路由与样式配置
 * @returns 带 `namespace` 与 `type` 标识的关系 IR 对象
 */
export const createRelation = (input: RelationCreateOptions): IRGraphRelation => ({
  namespace: GRAPH_NAMESPACE,
  type: GraphType.Relation,
  ...input,
});
