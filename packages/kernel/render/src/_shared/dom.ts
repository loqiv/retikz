const resolveRealmConstructor = (
  value: unknown,
  owner: Node | null | undefined,
  name: string,
): (abstract new (...args: Array<never>) => unknown) | undefined => {
  const ownerView = owner?.ownerDocument?.defaultView;
  const valueView = (value as Partial<Node> | null | undefined)?.ownerDocument?.defaultView;
  const view = ownerView ?? valueView ?? globalThis;
  const ctor = Reflect.get(view, name);
  return typeof ctor === 'function' ? ctor : undefined;
};

/** 解析节点所属文档的窗口对象，兼容跨窗口（如 iframe）与无窗口环境 */
export const getOwnerWindow = (node: Node | null | undefined): (Window & typeof globalThis) | undefined =>
  node?.ownerDocument?.defaultView ?? (typeof window === 'undefined' ? undefined : window);

/** 跨窗口安全判断值是否为指定宿主 DOM 构造器的实例 */
export const isDomInstanceOf = <TInstance>(
  value: unknown,
  ctorName: string,
  owner?: Node | null,
): value is TInstance => {
  if (typeof value !== 'object' || value === null) return false;
  const ctor = resolveRealmConstructor(value, owner, ctorName);
  return ctor !== undefined && value instanceof ctor;
};

/** 跨窗口安全判断值是否为 DOM `Node` */
export const isDomNode = (value: unknown, owner?: Node | null): value is Node =>
  isDomInstanceOf<Node>(value, 'Node', owner);

/** 跨窗口安全判断值是否为 DOM `Element` */
export const isDomElement = (value: unknown, owner?: Node | null): value is Element =>
  isDomInstanceOf<Element>(value, 'Element', owner);

/** 跨窗口安全判断值是否为 DOM `Text` 节点 */
export const isTextNode = (value: unknown, owner?: Node | null): value is Text =>
  isDomInstanceOf<Text>(value, 'Text', owner);
