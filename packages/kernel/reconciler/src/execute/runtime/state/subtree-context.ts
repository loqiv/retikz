import type { CompositeInputScope } from '@retikz/core';

/** 随子项声明保留的局部绑定，不捕获祖先环境 */
export type ProvidedInputs = CompositeInputScope & {
  readonly provided?: ReadonlyMap<object, unknown>;
  readonly transparentScope?: true;
};

/** 仅在进入提供值的分支时创建环境节点 */
export type ContextBindings = Readonly<{ values: ReadonlyMap<object, unknown>; parent?: ContextBindings }>;
export type ContextObserver = (key: object, binding: ContextBindings | undefined) => void;
export type ContextEnvironment = Readonly<{ bindings?: ContextBindings; observe?: ContextObserver }>;

export const enterContext = (
  parent?: ContextEnvironment,
  provided?: ReadonlyMap<object, unknown>,
): ContextEnvironment | undefined =>
  provided === undefined
    ? parent
    : { bindings: { values: provided, parent: parent?.bindings }, observe: parent?.observe };

export const findBinding = (environment: ContextEnvironment | undefined, key: object): ContextBindings | undefined => {
  for (let binding = environment?.bindings; binding; binding = binding.parent)
    if (binding.values.has(key)) return binding;
  return undefined;
};

/** 缓存命中也必须让外围测量看到其实际依赖 */
export const readBinding = (environment: ContextEnvironment | undefined, key: object): unknown => {
  const binding = findBinding(environment, key);
  environment?.observe?.(key, binding);
  return binding?.values.get(key);
};
