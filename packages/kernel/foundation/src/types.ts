import type { infer as ZodInfer } from 'zod';

import type { JsonObjectSchema } from './schema';

/**
 * 取得对象所有属性值的联合类型
 * @template T 提供属性值的对象类型
 */
export type ValueOf<T extends object> = T[keyof T];

/** 递归 JSON 值；数组采用只读类型以兼容 `as const` 字面量 */
export type JsonValue = string | number | boolean | null | ReadonlyArray<JsonValue> | { [key: string]: JsonValue };

/** 字符串键 JSON 对象 */
export type JsonObject = ZodInfer<typeof JsonObjectSchema>;

/**
 * 严格双向检查两个类型是否完全等价（区分 `any`、`readonly` 与可选修饰符）
 * @template TActual 待比较的实际类型
 * @template TExpected 作为比较基准的预期类型
 */
export type AssertEqual<TActual, TExpected> =
  (<T>() => T extends TActual ? 1 : 2) extends <T>() => T extends TExpected ? 1 : 2 ? true : false;

/**
 * 保留已知字符串提示，同时接受任意字符串
 * @template T 已知字符串字面量的联合类型
 */
export type OpenString<T extends string> = T | (string & {});

/**
 * 将指定属性收窄为必填，同时保留其余属性
 * @template T 待调整属性的对象类型
 * @template TKey 需要设为必填的属性键
 */
export type WithRequiredProperties<T, TKey extends keyof T> = T & Required<Pick<T, TKey>>;

/**
 * 将指定属性扩展为可选，同时保留其余属性（对判别联合逐分支分配）
 * @template T 待调整属性的对象或联合类型
 * @template TKey 需要设为可选的属性键
 */
export type WithOptionalProperties<T, TKey extends keyof T> = T extends unknown
  ? Omit<T, TKey> & Partial<Pick<T, TKey>>
  : never;

/**
 * 从候选属性中恰好选择一个，其余属性不能同时提供
 * @template T 候选属性集合
 */
export type RequireExactlyOne<T extends object> = {
  [TKey in keyof T]-?: Required<Pick<T, TKey>> & Omit<{ [TField in keyof T]?: never }, TKey>;
}[keyof T];

/**
 * 至少包含一个元素的只读数组
 * @template T 数组元素类型
 */
export type NonEmptyReadonlyArray<T> = readonly [T, ...Array<T>];

/**
 * 递归将对象、数组、元组、Map 与 Set 收窄为只读，保留原始值与函数不变
 * @template T 待收窄为深层只读的类型
 */
export type DeepReadonly<T> = T extends (...args: ReadonlyArray<never>) => unknown
  ? T
  : T extends ReadonlyMap<infer TKey, infer TValue>
    ? ReadonlyMap<DeepReadonly<TKey>, DeepReadonly<TValue>>
    : T extends ReadonlySet<infer TItem>
      ? ReadonlySet<DeepReadonly<TItem>>
      : T extends ReadonlyArray<infer TItem>
        ? number extends T['length']
          ? ReadonlyArray<DeepReadonly<TItem>>
          : { readonly [TKey in keyof T]: DeepReadonly<T[TKey]> }
        : T extends object
          ? { readonly [TKey in keyof T]: DeepReadonly<T[TKey]> }
          : T;

/** 相对根对象的属性路径；字符串表示对象属性键，数字表示数组下标 */
export type PropertyPath = ReadonlyArray<string | number>;

/**
 * 表示直接返回的值或解析为该值的 Promise
 * @template T 直接返回或 Promise 解析后的值类型
 */
export type Awaitable<T> = T | Promise<T>;
