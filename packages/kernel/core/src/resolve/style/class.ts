import { formatPropertyPath, mergeDefinedProperties } from '@retikz/foundation';
import type { JsonObject, PropertyPath } from '@retikz/foundation';
import { ZodError } from 'zod';
import type { ZodType } from 'zod';

import type { CanonicalTheme, MergedStyleDefaults } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import {
  StyleChannel,
  describeClassNameError,
  describeInvalidDefaultsKey,
  isValidClassName,
  isValidCompositeDefaultKey,
  isValidDefaultsKey,
} from '../../schemas';
import type { CompositeDefaultKey, IRClassValue, IRScopeDefaults, IRStyleDefaults } from '../../schemas';
import type { CompositeRegistry } from '../composite';
import { isFatalProbeError, registerFatalProbeError, safeThrownDetail, unwrapZodIssue } from '../diagnostics';
import {
  EMPTY_STYLE_DEFAULTS,
  mergeMergedStyleDefaults,
  mergeNodeChannel,
  mergePathChannel,
  readOwnClassDefaults,
} from './defaults';

const STYLE_CHANNEL_VALUES = new Set<string>(Object.values(StyleChannel));

type CompositeDefaultsOrigin = { kind: 'external'; name: string } | { kind: 'inline' };

type CompositeDefaultsSource = CompositeDefaultsOrigin & {
  path: PropertyPath;
  composites: CompositeRegistry;
};

const throwFatalContractError = (
  message: string,
  details: Readonly<Record<string, unknown>>,
  cause?: unknown,
): never => {
  const error = new RetikzCoreError(RetikzCoreErrorCode.Contract, message, { details, cause });
  registerFatalProbeError(error);
  throw error;
};

const failCompositeDefaults = (
  source: CompositeDefaultsOrigin,
  path: PropertyPath,
  detail: string,
  cause?: unknown,
  available?: ReadonlyArray<string>,
): never => {
  const details =
    source.kind === 'external'
      ? { name: source.name, fieldPath: path }
      : { irPath: path, ...(available === undefined ? {} : { available }) };
  const owner = source.kind === 'external' ? `Theme definition '${source.name}'` : 'Inline';
  return throwFatalContractError(
    `${owner} composite defaults at '${formatPropertyPath(path)}': ${detail}`,
    details,
    cause,
  );
};

const collectDefaultsSchemaKeys = (composites: CompositeRegistry): Array<string> => {
  const available: Array<string> = [];
  for (const [namespace, byType] of composites) {
    for (const [type, definition] of byType) {
      if (definition.defaultsSchema !== undefined) available.push(`${namespace}:${type}`);
    }
  }
  return available.sort();
};

/**
 * 在作者输入或编译边界断言类声明合法性，保留数组下标、纠错建议并登记为致命试算错误
 * @param value 元素的非空 class 字段
 * @param fieldPath 指向 class 字段的路径
 * @throws 类名非法时抛出已登记 fatal 的 RetikzCoreError(Contract)
 */
export const assertClassValue = (value: IRClassValue, fieldPath: PropertyPath): void => {
  if (typeof value === 'string') {
    if (isValidClassName(value)) return;
    throwFatalContractError(`Invalid class at '${formatPropertyPath(fieldPath)}': ${describeClassNameError(value)}`, {
      fieldPath,
      irPath: fieldPath,
    });
  }
  if (!Array.isArray(value)) {
    throwFatalContractError(`Invalid class at '${formatPropertyPath(fieldPath)}': ${describeClassNameError(value)}`, {
      fieldPath,
      irPath: fieldPath,
    });
  }
  for (let index = 0; index < value.length; index++) {
    const item: unknown = value[index];
    if (isValidClassName(item)) continue;
    const path = [...fieldPath, index];
    throwFatalContractError(`Invalid class at '${formatPropertyPath(path)}': ${describeClassNameError(item)}`, {
      fieldPath: path,
      irPath: path,
    });
  }
};

/** 将单类名展开为列表，保留重复项供同目录样式级联消费 */
export const expandClassNames = (value: IRClassValue | undefined): ReadonlyArray<string> | undefined =>
  typeof value === 'string' ? [value] : value?.length ? value : undefined;

/**
 * 提取当前元素自身的语义标签
 * @param value 元素自身的类声明
 * @returns 按首次出现顺序去重的标签，空声明返回 undefined
 */
export const dedupeClassNames = (value: IRClassValue | undefined): ReadonlyArray<string> | undefined => {
  if (value === undefined) return undefined;
  if (typeof value === 'string') return [value];
  if (value.length === 0) return undefined;
  if (value.length === 1) return value;
  if (value.length === 2) return value[0] === value[1] ? [value[0]] : value;
  return [...new Set(value)];
};

/** 按声明顺序叠加每个已定义类，重复项参与样式级联 */
export const resolveClassStyleDefaults = (
  value: IRClassValue | undefined,
  classes: CanonicalTheme['classes'],
  base: MergedStyleDefaults = EMPTY_STYLE_DEFAULTS,
): MergedStyleDefaults => {
  if (value === undefined) return base;
  if (typeof value === 'string') {
    const patch = readOwnClassDefaults(classes, value);
    return patch === undefined ? base : mergeMergedStyleDefaults(base, patch);
  }
  const names = expandClassNames(value);
  if (names === undefined) return base;
  let merged = base;
  for (const name of names) {
    const patch = readOwnClassDefaults(classes, name);
    if (patch !== undefined) merged = mergeMergedStyleDefaults(merged, patch);
  }
  return merged;
};

/** 仅按节点消费的 position 与 node 通道叠加实例类，避免热路径对 path 与 composites 通道执行无消费者合并 */
export const resolveNodeClassDefaults = (
  value: IRClassValue | undefined,
  classes: CanonicalTheme['classes'],
  base: MergedStyleDefaults = EMPTY_STYLE_DEFAULTS,
): MergedStyleDefaults => {
  if (value === undefined) return base;
  let position = base.position;
  let node = base.node;
  let changed = false;
  if (typeof value === 'string') {
    const patch = readOwnClassDefaults(classes, value);
    if (patch !== undefined) {
      if (patch.position !== undefined) {
        position = position === undefined ? patch.position : mergeDefinedProperties([position, patch.position]);
        changed = true;
      }
      if (patch.node !== undefined) {
        node = mergeNodeChannel(node, patch.node);
        changed = true;
      }
    }
  } else {
    for (const name of value) {
      const patch = readOwnClassDefaults(classes, name);
      if (patch === undefined) continue;
      if (patch.position !== undefined) {
        position = position === undefined ? patch.position : mergeDefinedProperties([position, patch.position]);
        changed = true;
      }
      if (patch.node !== undefined) {
        node = mergeNodeChannel(node, patch.node);
        changed = true;
      }
    }
  }
  if (!changed) return base;
  return {
    ...(base.composites === undefined ? {} : { composites: base.composites }),
    ...(position === undefined ? {} : { position }),
    ...(node === undefined ? {} : { node }),
    ...(base.path === undefined ? {} : { path: base.path }),
  };
};

/** 仅按路径消费的 path 通道叠加实例类，避免热路径对 node、position 与 composites 通道执行无消费者合并 */
export const resolvePathClassDefaults = (
  value: IRClassValue | undefined,
  classes: CanonicalTheme['classes'],
  base: MergedStyleDefaults = EMPTY_STYLE_DEFAULTS,
): MergedStyleDefaults => {
  if (value === undefined) return base;
  let path = base.path;
  let changed = false;
  if (typeof value === 'string') {
    const patch = readOwnClassDefaults(classes, value);
    if (patch !== undefined && patch.path !== undefined) {
      path = mergePathChannel(path, patch.path);
      changed = true;
    }
  } else {
    for (const name of value) {
      const patch = readOwnClassDefaults(classes, name);
      if (patch === undefined || patch.path === undefined) continue;
      path = mergePathChannel(path, patch.path);
      changed = true;
    }
  }
  if (!changed) return base;
  return {
    ...(base.composites === undefined ? {} : { composites: base.composites }),
    ...(base.position === undefined ? {} : { position: base.position }),
    ...(base.node === undefined ? {} : { node: base.node }),
    ...(path === undefined ? {} : { path }),
  };
};

/** 检查动态键与作用域 reset 数组项合法性，返回是否包含至少一个已赋值的复合默认通道键 */
export const assertInlineDefaultsKeys = (
  defaults: IRStyleDefaults,
  path: PropertyPath,
  allowsReset: boolean,
): boolean => {
  let hasCompositeKeys = false;
  for (const key in defaults) {
    if (!Object.hasOwn(defaults, key)) continue;
    if (key.includes(':')) {
      if (isValidCompositeDefaultKey(key)) {
        const layer: unknown = defaults[key];
        if (layer !== undefined) hasCompositeKeys = true;
        continue;
      }
      const keyPath = [...path, key];
      throwFatalContractError(
        `Invalid defaults at '${formatPropertyPath(keyPath)}': ${describeInvalidDefaultsKey(key, allowsReset)}`,
        { irPath: keyPath },
      );
    }
    if (!isValidDefaultsKey(key, allowsReset)) {
      const keyPath = [...path, key];
      throwFatalContractError(
        `Invalid defaults at '${formatPropertyPath(keyPath)}': ${describeInvalidDefaultsKey(key, allowsReset)}`,
        { irPath: keyPath },
      );
    }
  }
  if (allowsReset) {
    const reset = (defaults as IRScopeDefaults).reset;
    if (Array.isArray(reset)) {
      for (let index = 0; index < reset.length; index++) {
        const channel: unknown = reset[index];
        if (typeof channel === 'string' && (STYLE_CHANNEL_VALUES.has(channel) || isValidCompositeDefaultKey(channel))) {
          continue;
        }
        const resetPath = [...path, 'reset', index];
        throwFatalContractError(
          `Invalid defaults at '${formatPropertyPath(resetPath)}': Invalid reset channel '${String(channel)}'. Expected a Core channel ('position', 'node', 'path') or 'namespace:type'.`,
          { irPath: resetPath },
        );
      }
    }
  }
  return hasCompositeKeys;
};

/** 在各来源独立校验，保留定义解析出的层；只有外部主题可以跳过当前未注册的组件 */
export const resolveCompositeDefaultsMap = <TDefaults extends IRStyleDefaults>(
  defaults: TDefaults,
  source: CompositeDefaultsSource,
): TDefaults => {
  let result = defaults;
  for (const key in defaults) {
    if (!Object.hasOwn(defaults, key) || !key.includes(':') || !isValidCompositeDefaultKey(key)) continue;
    const compositeKey: CompositeDefaultKey = key;
    const layer: unknown = defaults[compositeKey];
    if (layer === undefined) continue;
    const separator = compositeKey.indexOf(':');
    const definition = source.composites.get(compositeKey.slice(0, separator))?.get(compositeKey.slice(separator + 1));
    const path = [...source.path, compositeKey];
    if (definition === undefined) {
      if (source.kind === 'inline') {
        const available = collectDefaultsSchemaKeys(source.composites);
        const hint = available.length > 0 ? ` Available defaults-enabled composites: ${available.join(', ')}.` : '';
        return failCompositeDefaults(
          source,
          path,
          `Composite '${compositeKey}' is not registered.${hint}`,
          undefined,
          available,
        );
      }
      if (result === defaults) result = { ...defaults };
      Reflect.deleteProperty(result, compositeKey);
      continue;
    }
    if (definition.defaultsSchema === undefined) {
      return failCompositeDefaults(source, path, `Composite '${compositeKey}' does not declare defaultsSchema.`);
    }

    // 注册时只擦除具体组件的字段类型，TDefaults 的 JsonObject 上界仍由定义契约保证
    const schema = definition.defaultsSchema as ZodType<JsonObject>;
    let parsed: JsonObject;
    try {
      parsed = schema.parse(layer);
    } catch (cause) {
      if (isFatalProbeError(cause)) throw cause;
      if (cause instanceof ZodError) {
        const { issue: detail, path: rawPath } = unwrapZodIssue(cause.issues[0]);
        for (const segment of rawPath) path.push(typeof segment === 'symbol' ? String(segment) : segment);
        return failCompositeDefaults(source, path, detail.message, cause);
      }
      return failCompositeDefaults(source, path, safeThrownDetail(cause), cause);
    }
    if (parsed !== layer) {
      if (result === defaults) result = { ...defaults };
      const target: IRStyleDefaults = result;
      target[compositeKey] = parsed;
    }
  }
  return result;
};
