/** 解析节点所属文档的窗口对象，兼容跨窗口（如 iframe）与无窗口环境 */
export const getOwnerWindow = (node: Node | null | undefined): (Window & typeof globalThis) | undefined =>
  node?.ownerDocument?.defaultView ?? (typeof window === 'undefined' ? undefined : window);

const resolveRealmConstructor = (
  value: unknown,
  owner: Node | null | undefined,
  name: 'Node' | 'Element' | 'SVGElement' | 'SVGSVGElement' | 'Text',
): (abstract new (...args: Array<never>) => unknown) | undefined => {
  const ownerView = owner?.ownerDocument?.defaultView;
  const valueView = (value as Partial<Node> | null | undefined)?.ownerDocument?.defaultView;
  const view = ownerView ?? valueView ?? globalThis;
  const ctor = Reflect.get(view, name);
  return typeof ctor === 'function' ? (ctor) : undefined;
};

/** 跨窗口安全判断值是否为 DOM `Node` */
export const isDomNode = (value: unknown, owner?: Node | null): value is Node => {
  if (typeof value !== 'object' || value === null) return false;
  const ctor = resolveRealmConstructor(value, owner, 'Node');
  return ctor !== undefined && value instanceof ctor;
};

/** 跨窗口安全判断值是否为 DOM `Element` */
export const isDomElement = (value: unknown, owner?: Node | null): value is Element => {
  if (typeof value !== 'object' || value === null) return false;
  const ctor = resolveRealmConstructor(value, owner, 'Element');
  return ctor !== undefined && value instanceof ctor;
};

/** 跨窗口安全判断值是否为 `SVGElement` */
export const isSvgElement = (value: unknown, owner?: Node | null): value is SVGElement => {
  if (typeof value !== 'object' || value === null) return false;
  const ctor = resolveRealmConstructor(value, owner, 'SVGElement');
  return ctor !== undefined && value instanceof ctor;
};

/** 跨窗口安全判断值是否为 `SVGSVGElement` */
export const isSvgSvgElement = (value: unknown, owner?: Node | null): value is SVGSVGElement => {
  if (typeof value !== 'object' || value === null) return false;
  const ctor = resolveRealmConstructor(value, owner, 'SVGSVGElement');
  return ctor !== undefined && value instanceof ctor;
};

/** 跨窗口安全判断值是否为 DOM `Text` 节点 */
export const isTextNode = (value: unknown, owner?: Node | null): value is Text => {
  if (typeof value !== 'object' || value === null) return false;
  const ctor = resolveRealmConstructor(value, owner, 'Text');
  return ctor !== undefined && value instanceof ctor;
};
