import { NonBlankStringSchema, JsonValueSchema } from '@retikz/foundation';
import { core, strictObject, object, string } from 'zod';

import type { IRElementParticipation } from './participation';
import { ElementParticipationSchema } from './participation';

/** 组合节点共用的命名空间和类型字段 */
const compositeBaseShape = {
  id: NonBlankStringSchema.optional().describe('Scene-wide declaration address; does not publish composite geometry.'),
  key: string().optional().describe('Sibling identity for reconciliation, defaulting to the string index.'),
  namespace: NonBlankStringSchema.describe('Tier 2 domain namespace that selects the registered definition.'),
  type: NonBlankStringSchema.describe('Composite type name within the namespace.'),
  ...ElementParticipationSchema.shape,
};

/** 校验组合节点的公共字段并拒绝未声明字段 */
export const CompositeBaseSchema = strictObject(compositeBaseShape);

/**
 * 按 JSON 值类型直接构造独立副本，避免每个后代逐个试探联合分支。
 * 特殊值保留给原解析器诊断；从已读快照诊断，不能再次触发访问器或代理。
 */
const copyJson = (value: unknown, state: { needsValidation: boolean }): unknown => {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    const items = new Array<unknown>(value.length);
    for (let i = 0; i < items.length; i++) items[i] = copyJson(value[i], state);
    return items;
  }
  if (
    typeof value === 'object' &&
    !Object.hasOwn(value, 'constructor') &&
    !Object.getOwnPropertySymbols(value).length &&
    core.util.isPlainObject(value)
  ) {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (key !== '__proto__') result[key] = copyJson(Reflect.get(value, key), state);
    }
    return result;
  }
  state.needsValidation = true;
  return value;
};

// 只定制本地副本的执行入口，保留共享 JSON Schema 的递归声明、元数据和诊断。
const CompositeValueSchema = JsonValueSchema.clone();
CompositeValueSchema._zod.run = (payload, context) => {
  const state = { needsValidation: false };
  payload.value = copyJson(payload.value, state);
  return state.needsValidation ? JsonValueSchema._zod.run(payload, context) : payload;
};

/** 校验组合节点公共字段，并允许领域定义进一步解析的 JSON 扩展字段 */
export const CompositeNodeSchema = object(compositeBaseShape).catchall(CompositeValueSchema);

/** 开放复合组件 IR 基类型（宽松形态；各具体组件的精确类型由对应领域 schema 推导） */
export type IRComposite = IRElementParticipation & {
  /** 同父声明身份 */
  key?: string;
  /** 声明的场景操作地址，不发布几何 */
  id?: string;
  /** 复合组件所属的注册命名空间 */
  namespace: string;
  /** 命名空间内用于匹配组件定义的类型标识 */
  type: string;
} & Record<string, unknown>;
