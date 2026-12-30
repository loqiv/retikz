import { RetikzError } from '@retikz/foundation';
import type { AnyInputEmbedAdapter } from '@retikz/vanilla';
import type { FC, ReactElement } from 'react';

import { RetikzReactError, RetikzReactErrorCode } from '../error';

/** React 收集父级为嵌入组件输入工厂提供的稳定上下文 */
export type ReactInputEmbedContext = Readonly<{
  /** 当前嵌入组件在 Scene 中的稳定 identity */
  id: string;
  /** 当前嵌入组件匹配的 Vanilla adapter kind */
  kind: string;
}>;

/**
 * 将映射后的 React 组件属性与当前嵌入上下文转换为 Vanilla 嵌入适配器输入的函数签名
 * @template TInput 传递给 `InputEmbedAdapter.lower` 的领域输入类型，默认为 `unknown`
 * @param props 已经过 `mapReactItemKey` 映射的只读 React 属性对象
 * @param context 当前嵌入组件在场景中的稳定上下文（含 `id` 与 `kind`）
 * @returns 交给 Vanilla 嵌入适配器的输入对象
 */
export type ReactInputEmbedPropsFactory<TInput = unknown> = (
  props: Readonly<Record<string, unknown>>,
  context: ReactInputEmbedContext,
) => TInput;

/**
 * 声明符合 Retikz Tier 2 静态嵌入协议的 React 组件类型
 * @description 携带 `isTier2Embeddable: true` 与静态 `inputEmbedAdapter` 的函数组件在 JSX 场景收集阶段会被识别为 Tier 2 嵌入节点，
 * 由 Kernel React 跳过普通组件展开并直接交由对应的 Vanilla 适配器下沉；可选的 `createInputEmbedProps` 用于在进入适配器前转换 React 属性
 * @template TProps React 组件对外接受的属性类型
 * @template TInput 传递给 Vanilla 嵌入适配器的领域输入类型，默认为 `unknown`
 * @template TAdapter 绑定的 Vanilla 嵌入适配器类型，默认为 `AnyInputEmbedAdapter`
 */
export type ReactEmbeddableComponent<
  TProps,
  TInput = unknown,
  TAdapter extends AnyInputEmbedAdapter = AnyInputEmbedAdapter,
> = FC<TProps> & {
  /** 静态协议标记；为 `true` 时，JSX 收集器将其按 Tier 2 嵌入组件处理而不展开组件函数 */
  isTier2Embeddable: true;
  /** 将领域输入下沉为 Core Source IR 与编译依赖的 Vanilla 嵌入适配器 */
  inputEmbedAdapter: TAdapter;
  /** 可选的属性转换工厂，根据 React props 与嵌入上下文构造适配器输入；省略时直接透传映射后的 props */
  createInputEmbedProps?: ReactInputEmbedPropsFactory<TInput>;
};

/** 将底层 IR 的 `key` 身份属性统一暴露为 React 侧的 `itemKey`，避免与 React 保留的 `key` 冲突 */
export type ReactItemKeyProps = Readonly<{
  /** 当前元素在同级列表中的稳定声明身份，映射到 IR 的 `key` 字段；不会读取 React 保留的 `key` 属性 */
  itemKey?: string;
}>;

/** 根据底层 `key` 字段的必填性与值域构造 React 侧 `itemKey` 字段 */
type ReactItemKeyProperty<TProps> = string extends keyof TProps
  ? ReactItemKeyProps
  : 'key' extends keyof TProps
    ? Record<never, never> extends Pick<TProps, 'key'>
      ? { readonly itemKey?: TProps['key'] }
      : { readonly itemKey: TProps['key'] }
    : ReactItemKeyProps;

/**
 * 对（含联合类型的）属性类型逐分支移除底层 IR 的 `key` 并补充 React 侧的 `itemKey`，保留原 `key` 的必填性与值域
 * @template TProps 原始 Vanilla / IR 输入属性类型
 */
export type WithReactItemKey<TProps> = TProps extends unknown
  ? Omit<TProps, 'key'> & ReactItemKeyProperty<TProps>
  : never;

/** 允许 `mapReactItemKey` 保留强类型映射的输入形状 */
type InputReactItemKeyMap = Readonly<Record<string, unknown>> & {
  readonly itemKey?: string;
  readonly key?: string;
};

/** 根据 React 侧 `itemKey` 与已有 `key` 的必填性与值域构造还原后的 `key` 字段 */
type MappedKeyProperty<TProps> = 'itemKey' extends keyof TProps
  ? Record<never, never> extends Pick<TProps, 'itemKey'>
    ? 'key' extends keyof TProps
      ? Record<never, never> extends Pick<TProps, 'key'>
        ? { readonly key?: TProps['key'] | Exclude<TProps['itemKey'], undefined> }
        : { readonly key: TProps['key'] | Exclude<TProps['itemKey'], undefined> }
      : { readonly key?: Exclude<TProps['itemKey'], undefined> }
    : undefined extends TProps['itemKey']
      ? 'key' extends keyof TProps
        ? Record<never, never> extends Pick<TProps, 'key'>
          ? { readonly key?: TProps['key'] | Exclude<TProps['itemKey'], undefined> }
          : { readonly key: TProps['key'] | Exclude<TProps['itemKey'], undefined> }
        : { readonly key?: Exclude<TProps['itemKey'], undefined> }
      : { readonly key: TProps['itemKey'] }
  : 'key' extends keyof TProps
    ? Pick<TProps, 'key'>
    : Record<never, never>;

/**
 * 对（含联合类型的）React 属性逐分支将 `itemKey` 还原为 Vanilla / IR 的 `key` 字段，保留必填性与值域
 * @template TProps 原始 React 组件属性类型
 */
export type MappedReactItemKey<TProps> = TProps extends unknown
  ? Omit<TProps, 'itemKey' | 'key'> & MappedKeyProperty<TProps>
  : never;

/** 组件类型上可读取的可嵌入静态属性形状 */
type MaybeEmbeddableType = {
  /** 为 true 时，JSX 收集器按 Tier 2 嵌入组件处理，不展开组件函数 */
  isTier2Embeddable?: boolean;
  /** 将组件输入转换为场景节点及编译依赖的 Vanilla 适配器；声明可嵌入时必须提供 */
  inputEmbedAdapter?: AnyInputEmbedAdapter;
  /** 根据 React props 和当前嵌入位置构造适配器输入；省略时直接传递原 props */
  createInputEmbedProps?: ReactInputEmbedPropsFactory;
  /** 缺少适配器时，错误消息优先使用的组件显示名 */
  displayName?: string;
  /** 未设置 displayName 时用于错误消息的组件函数名 */
  name?: string;
};

/** 宿主标签不携带组件静态属性 */
const asMaybeEmbeddable = (type: ReactElement['type']): MaybeEmbeddableType | null =>
  typeof type === 'string' ? null : (type as MaybeEmbeddableType);

/**
 * 将 React 组件属性中的 `itemKey` 转换为 Vanilla / IR 的 `key` 字段（幂等，未传 `itemKey` 时直接返回原对象）
 * @template TProps 原始 React 组件属性类型；若显式声明 `itemKey` 或 `key`，其值域必须为 `string | undefined`
 * @param props React 组件属性对象
 * @returns 剥离 `itemKey` 并在有值时写入 `key` 的输入属性对象
 * @throws {RetikzReactError} 显式传入了非字符串且非 `undefined` 的 `itemKey` 时抛出
 */
export function mapReactItemKey<TProps extends InputReactItemKeyMap>(props: TProps): MappedReactItemKey<TProps>;
/**
 * 将动态键值记录中的 `itemKey` 转换为 `key` 字段（幂等，返回只读动态记录）
 * @template TProps 动态键值属性对象类型
 * @param props 动态键值属性对象
 * @returns 剥离 `itemKey` 并在有值时写入 `key` 的只读记录
 * @throws {RetikzReactError} 显式传入了非字符串且非 `undefined` 的 `itemKey` 时抛出
 */
export function mapReactItemKey<TProps extends Readonly<Record<string, unknown>>>(
  props: TProps & (string extends keyof TProps ? unknown : never),
): Readonly<Record<string, unknown>>;
export function mapReactItemKey(props: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  if (!Object.hasOwn(props, 'itemKey')) return props;
  const { itemKey, ...rest } = props;
  if (itemKey === undefined) return rest;
  if (typeof itemKey !== 'string') {
    throw new RetikzReactError(
      RetikzReactErrorCode.Kernel,
      `[retikz] itemKey 必须为字符串或 undefined，收到 ${typeof itemKey}`,
    );
  }
  return { ...rest, key: itemKey };
}

/** 解析组件对应的 Vanilla 嵌入适配器；标记了 `isTier2Embeddable` 但缺少适配器时抛错 */
export const readInputEmbedAdapter = (type: ReactElement['type']): AnyInputEmbedAdapter | null => {
  const candidate = asMaybeEmbeddable(type);
  if (candidate?.isTier2Embeddable === true) {
    const adapter = candidate.inputEmbedAdapter;
    if (adapter !== undefined) return adapter;

    const name = candidate.displayName || candidate.name || '匿名组件';
    throw new RetikzReactError(
      RetikzReactErrorCode.Kernel,
      `[retikz] <${name}> 标记了 isTier2Embeddable 但未提供 inputEmbedAdapter`,
    );
  }

  return null;
};

/** 映射 `itemKey` 并按组件静态工厂生成 Vanilla 嵌入适配器输入（保留工厂 `this` 绑定） */
export const createInputEmbedProps = (
  type: ReactElement['type'],
  props: Readonly<Record<string, unknown>>,
  context: ReactInputEmbedContext,
): unknown => {
  const mappedProps = mapReactItemKey(props);
  const candidate = asMaybeEmbeddable(type);
  if (candidate?.createInputEmbedProps === undefined) return mappedProps;
  try {
    return candidate.createInputEmbedProps(mappedProps, context);
  } catch (cause) {
    if (cause instanceof RetikzError) throw cause;
    const name = candidate.displayName || candidate.name || '匿名组件';
    throw new RetikzReactError(RetikzReactErrorCode.Kernel, `[retikz] <${name}> 的 createInputEmbedProps 执行失败`, {
      cause,
    });
  }
};
