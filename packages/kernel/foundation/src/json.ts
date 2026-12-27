import { RetikzFoundationError, RetikzFoundationErrorCode } from './error';
import type { PropertyPath } from './types';

const IDENTIFIER_SEGMENT_PATTERN = /^[A-Za-z_$][\w$]*$/u;

const appendPropertyPath = (root: string, path: PropertyPath): string => {
  let formatted = root;
  for (const segment of path) {
    if (typeof segment === 'number') formatted += `[${segment}]`;
    else if (IDENTIFIER_SEGMENT_PATTERN.test(segment)) formatted += `${formatted.length === 0 ? '' : '.'}${segment}`;
    else formatted += `[${JSON.stringify(segment)}]`;
  }
  return formatted;
};

/** 在一次调用内校验容器并按需复制，错误路径只在失败时组装 */
const inspectPlainData = (value: unknown, path: string, shouldCloneJson: boolean): unknown => {
  if (value === null || typeof value !== 'object') {
    if (!shouldCloneJson) return value;
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (Number.isFinite(value)) return value;
      throw new RetikzFoundationError({
        code: RetikzFoundationErrorCode.Json,
        message: `${path} must contain only finite JSON numbers`,
        details: Object.freeze({ path }),
        cause: value,
      });
    }
    throw new RetikzFoundationError({
      code: RetikzFoundationErrorCode.Json,
      message: `${path} must be JSON-safe plain data`,
      details: Object.freeze({ path }),
      cause: value,
    });
  }

  let ancestors: Set<object> | undefined;
  let pathSegments: Array<string | number> | undefined;

  const throwPlainDataError = (reason: string, cause?: unknown): never => {
    const currentPath =
      pathSegments === undefined || pathSegments.length === 0 ? path : appendPropertyPath(path, pathSegments);
    throw new RetikzFoundationError({
      code: RetikzFoundationErrorCode.Json,
      message: `${currentPath} ${reason}`,
      details: Object.freeze({ path: currentPath }),
      cause,
    });
  };

  const validateScalarChild = (segment: string | number, entry: unknown): unknown => {
    if (!shouldCloneJson || entry === null || typeof entry === 'string' || typeof entry === 'boolean') return entry;
    if (typeof entry === 'number') {
      if (Number.isFinite(entry)) return entry;
      pathSegments ??= [];
      pathSegments.push(segment);
      return throwPlainDataError('must contain only finite JSON numbers', entry);
    }
    pathSegments ??= [];
    pathSegments.push(segment);
    return throwPlainDataError('must be JSON-safe plain data', entry);
  };

  const inspectContainer = (input: object): object => {
    if (ancestors?.has(input)) return throwPlainDataError('must not contain cyclic references', input);
    if (Object.getOwnPropertySymbols(input).length > 0) {
      return throwPlainDataError('must not contain symbol keys', input);
    }

    // 只有继续进入子容器时，当前节点才需要参与后代的循环检测
    let tracksChildren = false;

    try {
      if (Array.isArray(input)) {
        if (Object.getPrototypeOf(input) !== Array.prototype) {
          return throwPlainDataError('must contain only plain objects and arrays', input);
        }

        const propertyNames = Object.getOwnPropertyNames(input);
        if (propertyNames.length !== input.length + 1) {
          return throwPlainDataError('must not contain sparse items or extra array properties', input);
        }

        const output: Array<unknown> | undefined = shouldCloneJson ? new Array<unknown>(input.length) : undefined;

        for (let index = 0; index < input.length; index += 1) {
          const descriptor = Object.getOwnPropertyDescriptor(input, index);
          if (descriptor === undefined || !descriptor.enumerable || !('value' in descriptor)) {
            pathSegments ??= [];
            pathSegments.push(index);
            return throwPlainDataError('must be an enumerable JSON data item', input);
          }

          const entry = descriptor.value;
          let inspected: unknown;
          if (entry !== null && typeof entry === 'object') {
            pathSegments ??= [];
            pathSegments.push(index);
            if (!tracksChildren) {
              ancestors ??= new Set();
              ancestors.add(input);
              tracksChildren = true;
            }
            inspected = inspectContainer(entry);
            pathSegments.pop();
          } else {
            inspected = validateScalarChild(index, entry);
          }
          if (output !== undefined) output[index] = inspected;
        }

        return output === undefined ? input : Object.freeze(output);
      }

      const prototype = Object.getPrototypeOf(input);
      if (prototype !== Object.prototype && prototype !== null) {
        return throwPlainDataError('must contain only plain objects and arrays', input);
      }

      // 写入前移除原型，保留 null 原型语义，同时允许 V8 使用快速属性存储
      const output = shouldCloneJson ? (Object.setPrototypeOf({}, null) as Record<string, unknown>) : undefined;

      for (const key of Object.getOwnPropertyNames(input)) {
        const descriptor = Object.getOwnPropertyDescriptor(input, key);
        if (descriptor === undefined || !descriptor.enumerable || !('value' in descriptor)) {
          pathSegments ??= [];
          pathSegments.push(key);
          return throwPlainDataError('must be an enumerable JSON data property', input);
        }

        const entry = descriptor.value;
        let inspected: unknown;
        if (entry !== null && typeof entry === 'object') {
          pathSegments ??= [];
          pathSegments.push(key);
          if (!tracksChildren) {
            ancestors ??= new Set();
            ancestors.add(input);
            tracksChildren = true;
          }
          inspected = inspectContainer(entry);
          pathSegments.pop();
        } else {
          inspected = validateScalarChild(key, entry);
        }
        if (output !== undefined) output[key] = inspected;
      }

      return output === undefined ? input : Object.freeze(output);
    } finally {
      if (tracksChildren) ancestors?.delete(input);
    }
  };

  return inspectContainer(value);
};

/**
 * 按路径段内容与类型判断两条属性路径是否相等
 * @param left 左侧属性路径
 * @param right 右侧属性路径
 * @returns 长度、每段值及字符串/数字类型均完全一致时返回 true
 */
export const isPropertyPathEqual = (left: PropertyPath, right: PropertyPath): boolean =>
  left.length === right.length && left.every((segment, index) => segment === right[index]);

/**
 * 判断属性路径是否以指定前缀开头（包含前缀自身）
 * @param path 待检查的完整属性路径
 * @param prefix 预期的前缀路径
 * @returns `path` 的前 `prefix.length` 段与 `prefix` 逐段相等时返回 true
 */
export const hasPropertyPathPrefix = (path: PropertyPath, prefix: PropertyPath): boolean =>
  prefix.length <= path.length && prefix.every((segment, index) => segment === path[index]);

/**
 * 逐段比较两条属性路径的顺序
 * @description 数字段按数值大小排序并排在字符串段之前，字符串段按 UTF-16 码元顺序比较；前缀相同时祖先路径排在后代之前
 * @param left 左侧属性路径
 * @param right 右侧属性路径
 * @returns 负数表示 `left` 靠前，0 表示相等，正数表示 `right` 靠前
 */
export const comparePropertyPaths = (left: PropertyPath, right: PropertyPath): number => {
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    const a = left[index];
    const b = right[index];
    if (a === b) continue;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    if (typeof a !== typeof b) return typeof a === 'number' ? -1 : 1;
    return a < b ? -1 : 1;
  }
  return left.length - right.length;
};

/**
 * 将属性路径编码为可用于 Map 键的稳定字符串，保留数字与字符串段的区别
 * @description 按段顺序直接编码，不受数组容器自定义 `toJSON` 影响
 * @param path 待编码的属性路径
 * @returns JSON 数组格式的路径键字符串
 */
export const encodePropertyPath = (path: PropertyPath): string => {
  let encoded = '[';
  for (let index = 0; index < path.length; index += 1) {
    if (index > 0) encoded += ',';
    const segment = path[index];
    encoded +=
      typeof segment === 'number' ? (Number.isFinite(segment) ? String(segment) : 'null') : JSON.stringify(segment);
  }
  return `${encoded}]`;
};

/**
 * 将属性路径格式化为可读的属性访问表达式，空路径显示为 `$`
 * @param path 待格式化的属性路径
 * @returns 可读路径字符串；合法标识符用点号连接，数组下标与特殊键名使用方括号
 */
export const formatPropertyPath = (path: PropertyPath): string => appendPropertyPath('', path) || '$';

/**
 * 沿属性路径读取自身属性
 * @description 数组仅接受非负安全整数下标，非数组对象（不校验原型链）仅接受字符串自身属性键；路径段不匹配或属性缺失时返回 `undefined`；读取属性访问器时若 getter 抛错则原样传播
 * @param root 读取起点
 * @param path 相对根对象的属性路径
 * @returns 目标位置的值；路径无效或属性不存在时返回 `undefined`
 */
export const readPropertyPath = (root: unknown, path: PropertyPath): unknown => {
  let current = root;
  for (const segment of path) {
    if (current === null || typeof current !== 'object') return undefined;
    if (Array.isArray(current)) {
      if (typeof segment !== 'number' || !Number.isSafeInteger(segment) || segment < 0) return undefined;
    } else if (typeof segment !== 'string') return undefined;
    if (!Object.hasOwn(current, segment)) return undefined;
    current = (current as Record<string | number, unknown>)[segment];
  }
  return current;
};

/**
 * 断言外部数据树仅由普通对象、普通数组与安全属性描述符组成
 * @description 在读取属性前排除自定义原型、accessor、symbol 键、稀疏/扩展数组与循环引用；叶子标量值域交由调用方 schema 校验
 * @param value 待检查的外部数据树
 * @param path 错误消息中用于定位根值的路径，默认 `'value'`
 * @throws 检测到非法容器、属性描述符或循环引用时抛出 `RetikzFoundationError`
 */
export const assertPlainDataContainers = (value: unknown, path = 'value'): void => {
  inspectPlainData(value, path, false);
};

/**
 * 校验 JSON 安全的普通数据，并创建脱离原输入的深冻结副本
 * @description 克隆后的对象统一使用 `null` 原型且递归冻结，消费方应使用 `Object.hasOwn` 而非原型方法访问属性；静态返回类型保持 `T` 以兼容 Zod 与几何类型契约
 * @template T 输入值的静态类型
 * @param value 待校验并复制的 JSON 数据
 * @param path 错误消息中用于定位根值的路径，默认 `'value'`
 * @returns 与输入结构相同、不共享可变容器的深冻结副本
 * @throws 遇到非有限数、非 JSON 标量、非普通对象/数组、accessor、symbol 键或循环引用时抛出 `RetikzFoundationError`
 */
export const cloneAndFreezeJson = <T>(value: T, path = 'value'): T => inspectPlainData(value, path, true) as T;

/**
 * 递归比较两棵 JSON 数据树的结构与值是否相等
 * @description 对象属性顺序不影响结果，数组按索引顺序比较，标量使用 `Object.is`（因此 `0` 与 `-0` 不相等），不修改输入。调用方需保证输入为合法 JSON 数据树；不执行合法性校验，不支持循环引用、`Date`、`Map` 或 class 实例
 * @param left 左侧 JSON 数据树
 * @param right 右侧 JSON 数据树
 * @returns 两侧结构与值完全相等时返回 `true`
 */
export const isJsonStructurallyEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;

  const leftIsArray = Array.isArray(left);
  if (leftIsArray !== Array.isArray(right)) return false;
  if (leftIsArray) {
    const rightArr = right as ReadonlyArray<unknown>;
    if (left.length !== rightArr.length) return false;

    for (let index = 0; index < left.length; index += 1) {
      const lv = left[index];
      const rv = rightArr[index];
      if ((lv === undefined && !Object.hasOwn(left, index)) || (rv === undefined && !Object.hasOwn(rightArr, index))) {
        return false;
      }
      if (!isJsonStructurallyEqual(lv, rv)) return false;
    }

    return true;
  }

  const leftObj = left as Record<string, unknown>;
  const rightObj = right as Record<string, unknown>;
  let leftKeyCount = 0;
  for (const key in leftObj) {
    if (!Object.hasOwn(leftObj, key)) continue;
    leftKeyCount += 1;
    if (!Object.hasOwn(rightObj, key)) return false;
    if (!isJsonStructurallyEqual(leftObj[key], rightObj[key])) return false;
  }

  let rightKeyCount = 0;
  for (const key in rightObj) {
    if (!Object.hasOwn(rightObj, key)) continue;
    rightKeyCount += 1;
    if (rightKeyCount > leftKeyCount) return false;
  }

  return rightKeyCount === leftKeyCount;
};
