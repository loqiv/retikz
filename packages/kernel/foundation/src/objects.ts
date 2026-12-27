import { RetikzFoundationError, RetikzFoundationErrorCode } from './error';

const EMPTY_ERROR_DETAILS = Object.freeze({});

/** 属性比较的配置项 */
export type ObjectPropertiesEqualOptions = Readonly<{
  /**
   * 展开普通对象或数组的最大层数，必须为非负安全整数；0 表示仅使用 `Object.is`
   * @default 1
   */
  depth?: number;
}>;

/**
 * 属性浅合并的写入策略
 * @template T 被合并的对象类型
 */
export type MergePropertiesOptions<T extends object> = Readonly<{
  /**
   * 决定源属性是否写入目标对象；首次写入时也会调用，返回 `false` 时跳过写入并保留已有值；省略时写入全部属性
   */
  shouldOverride?: (value: T[keyof T] | undefined, key: PropertyKey) => boolean;
}>;

const DEFINED_MERGE_OPTIONS: MergePropertiesOptions<Record<PropertyKey, unknown>> = {
  shouldOverride: (value: unknown) => value !== undefined,
};

/** 仅展开普通对象及原生数组；其他实例保留引用语义 */
const isPlainCompareContainer = (value: object, isArray: boolean): boolean => {
  const prototype = Object.getPrototypeOf(value);
  return isArray ? prototype === Array.prototype : prototype === Object.prototype || prototype === null;
};

/** 每层消耗一个深度单位，到达边界后不再读取属性 */
const isEqualAtDepth = (left: unknown, right: unknown, remaining: number): boolean => {
  if (Object.is(left, right)) return true;
  if (remaining === 0 || left === null || right === null || typeof left !== 'object' || typeof right !== 'object')
    return false;
  const leftIsArray = Array.isArray(left);
  if (leftIsArray !== Array.isArray(right)) return false;
  if (!isPlainCompareContainer(left, leftIsArray) || !isPlainCompareContainer(right, leftIsArray)) return false;
  if (leftIsArray && (left as ReadonlyArray<unknown>).length !== (right as ReadonlyArray<unknown>).length) return false;

  const leftAllKeys = Reflect.ownKeys(left);
  let leftEnumerableCount = 0;
  for (const key of leftAllKeys) {
    if (Object.prototype.propertyIsEnumerable.call(left, key)) {
      leftAllKeys[leftEnumerableCount] = key;
      leftEnumerableCount += 1;
    }
  }

  const rightAllKeys = Reflect.ownKeys(right);
  let rightEnumerableCount = 0;
  for (const key of rightAllKeys) {
    if (Object.prototype.propertyIsEnumerable.call(right, key)) rightEnumerableCount += 1;
  }
  if (leftEnumerableCount !== rightEnumerableCount) return false;

  for (let index = 0; index < leftEnumerableCount; index += 1) {
    const key = leftAllKeys[index];
    if (!Object.prototype.propertyIsEnumerable.call(right, key)) return false;
    const leftValue: unknown = Reflect.get(left, key);
    const rightValue: unknown = Reflect.get(right, key);
    if (!isEqualAtDepth(leftValue, rightValue, remaining - 1)) return false;
  }
  return true;
};

const setOwnProperty = (target: Record<PropertyKey, unknown>, key: PropertyKey, value: unknown): void => {
  if (key === '__proto__') {
    Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true });
  } else {
    target[key] = value;
  }
};

/**
 * 判断值是否为非 `null` 且非数组的对象值
 * @description 仅排除原始值、`null` 与数组，不校验原型链；`Date`、`Map` 等对象实例同样返回 `true`
 * @param value 待判断的值
 * @returns 为非 `null`、非数组的对象时返回 `true` 并收窄类型为 `Record<string, unknown>`
 */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * 在有限深度内比较普通对象与数组的自身可枚举属性
 * @description 到达深度上限或遇到其他对象实例时回退为 `Object.is` 比较；包含字符串与 symbol 键，数组长度与空位参与比较，忽略 `Object.prototype` 与 `null` 原型差异，属性顺序不影响结果，不修改输入
 * @param previous 左侧待比较值
 * @param current 右侧待比较值
 * @param options 比较配置；省略时默认展开 1 层（`{ depth: 1 }`）
 * @returns 两个值在指定深度内相等时返回 `true`
 * @throws `depth` 无效或属性读取失败时抛出 `RetikzFoundationError`，原始异常保留为 `cause`
 * @remarks 循环引用同样受深度上限截断，不提供循环图等价判断；访问器仅在遍历到对应属性时求值
 */
export const isObjectPropertiesEqual = (
  previous: unknown,
  current: unknown,
  options?: ObjectPropertiesEqualOptions,
): boolean => {
  const depth = options?.depth ?? 1;
  if (!Number.isSafeInteger(depth) || depth < 0) {
    throw new RetikzFoundationError({
      code: RetikzFoundationErrorCode.Default,
      message: 'Property comparison depth must be a non-negative safe integer.',
      details: { depth },
    });
  }

  try {
    return isEqualAtDepth(previous, current, depth);
  } catch (cause) {
    throw new RetikzFoundationError({
      code: RetikzFoundationErrorCode.Default,
      message: 'Failed to compare object properties.',
      details: EMPTY_ERROR_DETAILS,
      cause,
    });
  }
};

/**
 * 从左到右浅合并对象的自身可枚举属性，返回新对象
 * @description 包含字符串与 symbol 键，跳过 `undefined` 源；默认覆盖所有属性，不递归合并，不修改输入
 * @template T 被浅合并的对象类型
 * @param sources 按优先级从低到高排列的源对象
 * @param options 属性写入策略；默认 `{}`，不筛除源属性
 * @returns 合并后的新对象
 * @throws 属性读取或策略回调失败时抛出 `RetikzFoundationError`，原始异常保留为 `cause`
 */
export const mergeProperties = <T extends object>(
  sources: ReadonlyArray<Partial<Readonly<T>> | undefined>,
  options?: MergePropertiesOptions<NoInfer<T>>,
): Partial<T> => {
  const merged: Record<PropertyKey, unknown> = {};

  try {
    for (const source of sources) {
      if (source === undefined) continue;

      for (const key of Reflect.ownKeys(source)) {
        if (!Object.prototype.propertyIsEnumerable.call(source, key)) continue;

        const value = source[key as keyof T];
        if (options?.shouldOverride !== undefined && !options.shouldOverride(value, key)) continue;

        setOwnProperty(merged, key, value);
      }
    }
  } catch (cause) {
    throw new RetikzFoundationError({
      code: RetikzFoundationErrorCode.Default,
      message: 'Failed to merge object properties.',
      details: EMPTY_ERROR_DETAILS,
      cause,
    });
  }

  return merged as Partial<T>;
};

/**
 * 从左到右浅合并非 `undefined` 属性，返回新对象
 * @description 跳过 `undefined` 源与 `undefined` 属性值，保留 `null`、`false`、`0` 和空字符串；靠后的有效值优先，不递归合并，不修改输入
 * @template T 被浅合并的对象类型
 * @param sources 按优先级从低到高排列的源对象
 * @returns 过滤 `undefined` 属性后的新对象
 * @throws 属性读取失败时抛出 `RetikzFoundationError`，原始异常保留为 `cause`
 */
export const mergeDefinedProperties = <T extends object>(
  sources: ReadonlyArray<Partial<Readonly<T>> | undefined>,
): Partial<T> => mergeProperties(sources, DEFINED_MERGE_OPTIONS);

/**
 * 按指定键浅选非 `undefined` 属性，返回新对象
 * @description 跳过值为 `undefined` 的字段，保留 `null`、`false`、`0` 和空字符串
 * @template TSource 源对象类型
 * @template TKey 需要选取的属性键类型
 * @param source 待读取的源对象
 * @param fields 要读取的属性键列表
 * @returns 仅包含选中且值非 `undefined` 属性的新对象
 * @throws 属性读取失败时抛出 `RetikzFoundationError`，原始异常保留为 `cause`
 */
export const pickDefined = <TSource extends object, TKey extends keyof TSource>(
  source: TSource,
  fields: ReadonlyArray<TKey>,
): Partial<Pick<TSource, TKey>> => {
  const picked: Record<PropertyKey, unknown> = {};
  try {
    for (const key of fields) {
      const value = source[key];
      if (value !== undefined) {
        setOwnProperty(picked, key, value);
      }
    }
  } catch (cause) {
    throw new RetikzFoundationError({
      code: RetikzFoundationErrorCode.Default,
      message: 'Failed to select object properties.',
      details: EMPTY_ERROR_DETAILS,
      cause,
    });
  }
  return picked as Partial<Pick<TSource, TKey>>;
};
