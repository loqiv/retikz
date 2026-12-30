import { NonBlankStringSchema, JsonValueSchema } from '@retikz/foundation';
import { core, strictObject, object, string } from 'zod';

import { ClassValueSchema } from '../theme/class';
import type { IRClassValue } from '../theme/class';
import type { IRElementParticipation } from './participation';
import { ElementParticipationSchema } from './participation';

/** 组合节点共用的命名空间和类型字段 */
const compositeBaseShape = {
  id: NonBlankStringSchema.optional().describe('Scene-wide declaration address; does not publish composite geometry.'),
  class: ClassValueSchema.optional(),
  key: string().optional().describe('Sibling identity for reconciliation, defaulting to the string index.'),
  namespace: NonBlankStringSchema.describe('Tier 2 domain namespace that selects the registered definition.'),
  type: NonBlankStringSchema.describe('Composite type name within the namespace.'),
  ...ElementParticipationSchema.shape,
};

/** 复合组件基础字段配置 */
export const CompositeBaseSchema = strictObject(compositeBaseShape);

const verifiedJson = Symbol('verifiedJson');
type CompositeParseContext = core.ParseContext<core.$ZodIssue> & { [verifiedJson]: WeakSet<object> };
const compilations = new WeakMap<object, CompositeParseContext>();

/** 仅在本轮组件解析中借用稳定输入。公开 parse 不携带此上下文 */
export const compositeParseContext = (compilation: object): CompositeParseContext => {
  let context = compilations.get(compilation);
  if (!context) {
    context = { [verifiedJson]: new WeakSet() };
    compilations.set(compilation, context);
  }
  return context;
};

/**
 * 公开解析按位置构造独立副本；编译时只记录完整验证成功的子树。
 * 特殊值沿途恢复快照交给原解析器诊断，避免重新读取出错的属性
 */
const readJson = (value: unknown, state: { needsValidation: boolean; verified?: WeakSet<object> }): unknown => {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return value;
  const verified = state.needsValidation ? undefined : state.verified;
  if (typeof value === 'object' && verified?.has(value)) return value;
  if (Array.isArray(value)) {
    const length = value.length;
    let items = verified ? undefined : new Array<unknown>(length);
    for (let i = 0; i < length; i++) {
      if (!items && Object.getOwnPropertyDescriptor(value, i)?.get) state.needsValidation = true;
      const item = readJson(value[i], state);
      if (!items && state.needsValidation) {
        items = new Array<unknown>(length);
        for (let j = 0; j < i; j++) items[j] = value[j];
      }
      if (items) items[i] = item;
    }
    if (items) return items;
    verified?.add(value);
    return value;
  }
  if (
    typeof value === 'object' &&
    !Object.hasOwn(value, 'constructor') &&
    !Object.getOwnPropertySymbols(value).length &&
    core.util.isPlainObject(value)
  ) {
    if (verified && Object.hasOwn(value, '__proto__')) state.needsValidation = true;
    let result: Record<string, unknown> | undefined = verified && !state.needsValidation ? undefined : {};
    const keys = Object.keys(value);
    for (const key of keys) {
      if (key === '__proto__') continue;
      if (!result && Object.getOwnPropertyDescriptor(value, key)?.get) state.needsValidation = true;
      const item = readJson(Reflect.get(value, key), state);
      if (!result && state.needsValidation) {
        result = {};
        for (const previous of keys) {
          if (previous === key) break;
          result[previous] = Reflect.get(value, previous);
        }
      }
      if (result) result[key] = item;
    }
    if (result) return result;
    verified?.add(value);
    return value;
  }
  state.needsValidation = true;
  return value;
};

// 只定制本地副本的执行入口，保留共享 JSON Schema 的递归声明、元数据和诊断。
const CompositeValueSchema = JsonValueSchema.clone();
CompositeValueSchema._zod.run = (payload, context) => {
  const verified = (context as Partial<CompositeParseContext>)[verifiedJson];
  if (verified && payload.value !== null && typeof payload.value === 'object' && verified.has(payload.value))
    return payload;
  const state = { needsValidation: false, verified };
  payload.value = readJson(payload.value, state);
  return state.needsValidation ? JsonValueSchema._zod.run(payload, context) : payload;
};

/** 含扩展属性的复合组件配置 */
export const CompositeNodeSchema = object(compositeBaseShape).catchall(CompositeValueSchema);

/** 开放复合组件 IR 基类型（宽松形态；各具体组件的精确类型由对应领域 schema 推导） */
export type IRComposite = IRElementParticipation & {
  /** 实例自身的语义类与继承入口样式 */
  class?: IRClassValue;
  /** 同父声明身份 */
  key?: string;
  /** 声明的场景操作地址，不发布几何 */
  id?: string;
  /** 复合组件所属的注册命名空间 */
  namespace: string;
  /** 命名空间内用于匹配组件定义的类型标识 */
  type: string;
} & Record<string, unknown>;
