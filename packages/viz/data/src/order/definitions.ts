import { createReadonlyMap } from '@retikz/foundation';

import { RetikzDataError } from '../error';
import { BuiltinCategoryOrderMode } from '../model';
import type { FieldOrderContext, FieldOrderDefinition } from './contract';
import { defineFieldOrder } from './contract';

/** 把类别值拆成连续数字与非数字片段，并去掉数字片段的前导零以供自然排序比较 */
const tokenizeNatural = (value: string | number): Array<{ numeric: boolean; key: string }> => {
  const parts = String(value).match(/[0-9]+|[^0-9]+/g) ?? [];
  return parts.map(part => {
    const code = part.charCodeAt(0);
    const numeric = code >= 48 && code <= 57;
    return { numeric, key: numeric ? part.replace(/^0+/, '') : part };
  });
};

/** 按分段顺序比较自然排序分词结果：数字片段排在文本前，数字按数值大小比较，文本按码点比较 */
const compareNaturalTokens = (
  left: ReadonlyArray<{ numeric: boolean; key: string }>,
  right: ReadonlyArray<{ numeric: boolean; key: string }>,
): number => {
  const limit = Math.min(left.length, right.length);
  for (let index = 0; index < limit; index++) {
    const aPart = left[index];
    const bPart = right[index];
    if (aPart.numeric !== bPart.numeric) return aPart.numeric ? -1 : 1;
    if (aPart.numeric && aPart.key.length !== bPart.key.length) return aPart.key.length - bPart.key.length;
    if (aPart.key !== bPart.key) return aPart.key < bPart.key ? -1 : 1;
  }
  return left.length - right.length;
};

/** 自然升序比较：按文本与任意长度整数片段依次比较（如 `item2` 排在 `item10` 前），不改写原始值 */
const compareNatural = (a: string | number, b: string | number): number =>
  compareNaturalTokens(tokenizeNatural(a), tokenizeNatural(b));

/** 比较两个类别值：`numeric` 为 `true` 时按数值大小比较，否则转为字符串按本地字典序比较 */
const compareCategories = (a: string | number, b: string | number, numeric: boolean): number =>
  numeric ? (a === b ? 0 : a < b ? -1 : 1) : String(a).localeCompare(String(b));

const compareAppearance: FieldOrderDefinition['compare'] = () => 0;

const compareAscending: FieldOrderDefinition['compare'] = (a, b, context) =>
  compareCategories(
    a,
    b,
    context.values.every(value => typeof value === 'number'),
  );

const compareDescending: FieldOrderDefinition['compare'] = (a, b, context) =>
  -compareAscending(a, b, context) || context.values.indexOf(b) - context.values.indexOf(a);

const compareNaturalDescending: FieldOrderDefinition['compare'] = (a, b) => -compareNatural(a, b);

/** 判断是否为内置出现序规则；出现序无需拷贝或重新排序类别列表 */
export const isBuiltinAppearanceOrder = (definition: FieldOrderDefinition): boolean =>
  definition.compare === compareAppearance;

/** ⚡为内置排序规则预计算比较上下文（纯数值标记、位置索引或分词缓存）；自定义规则直接透传原 `compare` 方法 */
export const prepareCategoryComparator = (definition: FieldOrderDefinition, context: FieldOrderContext) => {
  if (definition.compare === compareAscending) {
    const numeric = context.values.every(value => typeof value === 'number');
    return (a: string | number, b: string | number) => compareCategories(a, b, numeric);
  }
  if (definition.compare === compareDescending) {
    const numeric = context.values.every(value => typeof value === 'number');
    const positions = new Map<string | number, number>();
    for (let index = 0; index < context.values.length; index++) positions.set(context.values[index], index);
    return (a: string | number, b: string | number) =>
      -compareCategories(a, b, numeric) || (positions.get(b) ?? -1) - (positions.get(a) ?? -1);
  }
  if (definition.compare === compareNatural || definition.compare === compareNaturalDescending) {
    const direction = definition.compare === compareNaturalDescending ? -1 : 1;
    const tokens = new Map<string | number, Array<{ numeric: boolean; key: string }>>();
    for (const value of context.values) tokens.set(value, tokenizeNatural(value));
    return (a: string | number, b: string | number) =>
      direction * compareNaturalTokens(tokens.get(a) ?? tokenizeNatural(a), tokens.get(b) ?? tokenizeNatural(b));
  }
  return (a: string | number, b: string | number) => definition.compare(a, b, context);
};

/** 内置分类排序规则列表，包含出现序、升降序与自然升降序共 5 种 */
export const BUILTIN_FIELD_ORDERS: ReadonlyArray<FieldOrderDefinition> = [
  defineFieldOrder({ name: BuiltinCategoryOrderMode.Appearance, compare: compareAppearance }),
  defineFieldOrder({ name: BuiltinCategoryOrderMode.Ascending, compare: compareAscending }),
  defineFieldOrder({ name: BuiltinCategoryOrderMode.Descending, compare: compareDescending }),
  defineFieldOrder({ name: BuiltinCategoryOrderMode.NaturalAscending, compare: compareNatural }),
  defineFieldOrder({ name: BuiltinCategoryOrderMode.NaturalDescending, compare: compareNaturalDescending }),
];

/** 共享只读内置分类排序注册表 */
export const BUILTIN_FIELD_ORDER_REGISTRY: ReadonlyMap<string, FieldOrderDefinition> = createReadonlyMap(
  new Map(BUILTIN_FIELD_ORDERS.map(definition => [definition.name, definition])),
);

/**
 * 合并请求内的分类顺序定义，禁止重复和覆盖内置名称
 * @param definitions 自定义排序列表；省略时仅包含内置排序
 * @returns 当前请求的只读名称到定义映射
 * @throws {RetikzDataError} 名称与内置或已有自定义名称重复时抛出
 */
export const resolveFieldOrderRegistry = (
  definitions: ReadonlyArray<FieldOrderDefinition> = [],
): ReadonlyMap<string, FieldOrderDefinition> => {
  if (definitions.length === 0) return BUILTIN_FIELD_ORDER_REGISTRY;
  const registry = new Map(BUILTIN_FIELD_ORDERS.map(definition => [definition.name, definition]));
  for (const definition of definitions) {
    if (registry.has(definition.name))
      throw new RetikzDataError(`data: duplicate field order registration "${definition.name}"`);
    registry.set(definition.name, definition);
  }
  return createReadonlyMap(registry);
};
