import { isDomInstanceOf } from '../../../_shared';
import type { SvgNode } from '../../emit';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const EMPTY_ANIMATIONS: Array<Animation> = [];

/** 物化或对账单个 SVG 元素节点时的访问钩子 */
export type SvgDomNodeVisitor = (node: SvgNode, element: SVGElement) => void;

/** 提取描述节点在非身份对账路径下使用的稳定匹配键（仅 `dom/` 内部复用） */
export const getDescriptorMatchKey = (node: SvgNode): string | undefined => {
  const publicId = node.attrs['data-retikz-id'];
  if (publicId !== undefined) return `public:${String(publicId)}`;
  return node.attrs.id === undefined ? undefined : `id:${node.attrs.id}`;
};

/** 提取既有 SVG 元素在非身份对账路径下使用的稳定匹配键（仅 `dom/` 内部复用） */
export const getElementMatchKey = (element: Element): string | undefined => {
  const publicId = element.getAttribute('data-retikz-id');
  if (publicId !== null) return `public:${publicId}`;

  const id = element.getAttribute('id');
  return id === null ? undefined : `id:${id}`;
};

/** 跨窗口安全判断值是否为 `SVGElement` */
export const isSvgElement = (value: unknown, owner?: Node | null): value is SVGElement =>
  isDomInstanceOf<SVGElement>(value, 'SVGElement', owner);

/** 跨窗口安全判断值是否为 `SVGSVGElement` */
export const isSvgSvgElement = (value: unknown, owner?: Node | null): value is SVGSVGElement =>
  isDomInstanceOf<SVGSVGElement>(value, 'SVGSVGElement', owner);

/** 兼容缺失 `Element.prototype.getAnimations` 的运行环境（如 jsdom），返回元素当前关联的动画列表 */
export const getElementAnimations = (element: Element): ReadonlyArray<Animation> =>
  typeof element.getAnimations === 'function' ? element.getAnimations() : EMPTY_ANIMATIONS;

/** 根据 SVG 描述节点创建 DOM 子树；传入 `onNode` 时按文档顺序同步通知每个新建元素 */
export const createSvgElement = (document: Document, node: SvgNode, onNode?: SvgDomNodeVisitor): SVGElement => {
  const element = document.createElementNS(SVG_NAMESPACE, node.tag);

  for (const [key, value] of Object.entries(node.attrs)) {
    if (value !== undefined) element.setAttribute(key, String(value));
  }

  if (node.style !== undefined) {
    for (const [key, value] of Object.entries(node.style)) {
      if (value !== undefined && value !== null) element.style.setProperty(key, String(value));
    }
  }

  onNode?.(node, element);

  if (node.children !== undefined) {
    for (const child of node.children) {
      element.appendChild(
        typeof child === 'string' ? document.createTextNode(child) : createSvgElement(document, child, onNode),
      );
    }
  }

  return element;
};

/** 在父节点的后缀子元素中查找与描述节点标签和匹配键一致的复用候选（无键时 O(1) 仅检当前位置） */
export const findElementCandidate = (parent: SVGElement, start: number, node: SvgNode): SVGElement | undefined => {
  const children = parent.childNodes;
  if (start >= children.length) return undefined;

  const key = getDescriptorMatchKey(node);
  if (key === undefined) {
    const candidate = children[start];
    return isSvgElement(candidate, parent) && candidate.localName === node.tag ? candidate : undefined;
  }

  for (let index = start; index < children.length; index += 1) {
    const candidate = children[index];
    if (!isSvgElement(candidate, parent) || candidate.localName !== node.tag) continue;
    if (getElementMatchKey(candidate) === key) return candidate;
  }

  return undefined;
};

/** 收集描述节点显式声明的属性名集合，用于保护宿主外部属性 */
export const collectDescriptorOwnedAttributes = (node: SvgNode): Set<string> => {
  const owned = new Set<string>();
  for (const [key, value] of Object.entries(node.attrs)) {
    if (value !== undefined) owned.add(key);
  }
  return owned;
};

/** 收集描述节点显式声明的内联样式键集合，用于保护宿主外部样式 */
export const collectDescriptorOwnedStyles = (node: SvgNode): Set<string> => {
  const owned = new Set<string>();
  if (node.style === undefined) return owned;
  for (const [key, value] of Object.entries(node.style)) {
    if (value !== undefined && value !== null) owned.add(key);
  }
  return owned;
};
