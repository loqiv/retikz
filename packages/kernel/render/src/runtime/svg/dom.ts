import { isDomInstanceOf, isTextNode } from '../../_shared';
import type { SvgNode } from '../../svg';
import { runBestEffortCleanup } from '../_shared';
import { isWaapiAnimationStyleOwned, prepareWaapiOwnedStyleBaseClaim } from './waapi';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const EMPTY_STRING_SET: ReadonlySet<string> = new Set();

/** 跨窗口安全判断值是否为 `SVGElement` */
export const isSvgElement = (value: unknown, owner?: Node | null): value is SVGElement =>
  isDomInstanceOf<SVGElement>(value, 'SVGElement', owner);

/** 跨窗口安全判断值是否为 `SVGSVGElement` */
export const isSvgSvgElement = (value: unknown, owner?: Node | null): value is SVGSVGElement =>
  isDomInstanceOf<SVGSVGElement>(value, 'SVGSVGElement', owner);

/** 将节点可逆移动或插入到指定父节点及参照子节点之前 */
export const moveNode = (parent: Node, node: Node, before: Node | null, journal: MutationJournal): void => {
  const previousParent = node.parentNode;
  const previousNext = node.nextSibling;
  journal.mutate(
    () => parent.insertBefore(node, before),
    () => {
      if (previousParent === null) node.parentNode?.removeChild(node);
      else previousParent.insertBefore(node, previousNext);
    },
  );
};

/** 可逆移除父节点下标 `count` 之后的全部尾部子节点 */
export const truncateChildren = (parent: Node, count: number, journal: MutationJournal): void => {
  while (parent.childNodes.length > count) {
    const child = parent.childNodes[count];
    const next = child.nextSibling;
    journal.mutate(
      () => parent.removeChild(child),
      () => parent.insertBefore(child, next),
    );
  }
};

/** `reconcileElement` 的可选控制项 */
type ReconcileElementOptions = Readonly<{
  preserveExternalAttributes?: boolean;
  previouslyOwnedAttributes?: ReadonlySet<string>;
  previouslyOwnedStyles?: ReadonlySet<string>;
  reconcileChildren?: boolean;
}>;

/** 为单个由渲染器托管的属性记录可逆更新 */
const reconcileAttribute = (
  element: SVGElement,
  key: string,
  value: string | undefined,
  journal: MutationJournal,
): void => {
  const previous = element.getAttribute(key);
  if (previous === value || (previous === null && value === undefined)) return;

  journal.mutate(
    () => (value === undefined ? element.removeAttribute(key) : element.setAttribute(key, value)),
    () => (previous === null ? element.removeAttribute(key) : element.setAttribute(key, previous)),
  );
};

/** 为单个由渲染器托管的内联样式属性记录可逆更新 */
const reconcileStyle = (
  element: SVGElement,
  key: string,
  value: string | undefined,
  journal: MutationJournal,
): void => {
  if (value !== undefined) {
    const baseClaim = prepareWaapiOwnedStyleBaseClaim(element, key, value);
    if (baseClaim !== undefined) journal.mutate(baseClaim.apply, baseClaim.undo);
  }

  const previous = element.style.getPropertyValue(key);
  if (previous === (value ?? '')) return;

  journal.mutate(
    () => (value === undefined ? element.style.removeProperty(key) : element.style.setProperty(key, value)),
    () => (previous.length === 0 ? element.style.removeProperty(key) : element.style.setProperty(key, previous)),
  );
};

/** 提取描述节点在非身份对账路径下使用的稳定匹配键 */
const descriptorKey = (node: SvgNode): string | undefined => {
  const publicId = node.attrs['data-retikz-id'];
  if (publicId !== undefined) return `public:${String(publicId)}`;
  return node.attrs.id === undefined ? undefined : `id:${node.attrs.id}`;
};

/** 提取既有 SVG 元素在非身份对账路径下使用的稳定匹配键 */
const elementKey = (element: Element): string | undefined => {
  const publicId = element.getAttribute('data-retikz-id');
  if (publicId !== null) return `public:${publicId}`;

  const id = element.getAttribute('id');

  return id === null ? undefined : `id:${id}`;
};

/** SVG 原地提交使用的可逆 DOM 变更日志；回滚时按逆序尽力撤销全部变更并重抛首个错误 */
export class MutationJournal {
  private readonly undoActions: Array<() => void> = [];

  /** 先登记撤销回调再执行变更，确保中途失败仍可回滚 */
  mutate(apply: () => void, undo: () => void): void {
    this.undoActions.push(undo);
    apply();
  }

  /** 按执行逆序撤销所有已记录的变更并清空日志 */
  rollback(): void {
    const pending = [...this.undoActions].reverse();
    this.undoActions.length = 0;
    runBestEffortCleanup(pending);
  }
}

/** 根据 SVG 描述节点创建尚未写入身份索引的 DOM 子树 */
export const createSvgElement = (document: Document, node: SvgNode): SVGElement => {
  const element = document.createElementNS(SVG_NAMESPACE, node.tag);

  for (const [key, value] of Object.entries(node.attrs)) {
    if (value !== undefined) element.setAttribute(key, String(value));
  }

  for (const [key, value] of Object.entries(node.style ?? {})) {
    if (value !== undefined && value !== null) element.style.setProperty(key, String(value));
  }

  for (const child of node.children ?? []) {
    element.appendChild(typeof child === 'string' ? document.createTextNode(child) : createSvgElement(document, child));
  }

  return element;
};

/** 在父节点的后缀子元素中查找与描述节点标签和匹配键一致的复用候选 */
export const findElementCandidate = (parent: SVGElement, start: number, node: SvgNode): SVGElement | undefined => {
  const key = descriptorKey(node);
  const children = parent.childNodes;

  for (let index = start; index < children.length; index += 1) {
    const candidate = children[index];
    if (!isSvgElement(candidate, parent) || candidate.localName !== node.tag) continue;
    if (key === undefined ? index === start : elementKey(candidate) === key) return candidate;
  }

  return undefined;
};

/** 将描述节点原地同步到既有 SVG 元素，并将全部变更记录到日志以便回滚 */
export const reconcileElement = (
  element: SVGElement,
  node: SvgNode,
  journal: MutationJournal,
  options: ReconcileElementOptions = {},
): void => {
  const {
    preserveExternalAttributes = false,
    previouslyOwnedAttributes = EMPTY_STRING_SET,
    previouslyOwnedStyles = EMPTY_STRING_SET,
    reconcileChildren = true,
  } = options;
  const nextAttributes = new Map(
    Object.entries(node.attrs)
      .filter((entry): entry is [string, string | number] => entry[1] !== undefined)
      .map(([key, value]) => [key, String(value)]),
  );
  if (preserveExternalAttributes) {
    for (const key of previouslyOwnedAttributes) {
      if (!nextAttributes.has(key)) reconcileAttribute(element, key, undefined, journal);
    }
  } else {
    for (const key of element.getAttributeNames()) {
      if (!nextAttributes.has(key) && key !== 'style') reconcileAttribute(element, key, undefined, journal);
    }
  }

  for (const [key, value] of nextAttributes) reconcileAttribute(element, key, value, journal);

  const nextStyle = new Map(
    Object.entries(node.style ?? {})
      .filter((entry): entry is [string, string | number] => entry[1] !== undefined && entry[1] !== null)
      .map(([key, value]) => [key, String(value)]),
  );
  if (preserveExternalAttributes) {
    for (const key of previouslyOwnedStyles) {
      if (!nextStyle.has(key) && !isWaapiAnimationStyleOwned(element, key)) {
        reconcileStyle(element, key, undefined, journal);
      }
    }
  } else {
    for (let index = element.style.length - 1; index >= 0; index -= 1) {
      const key = element.style.item(index);
      if (!nextStyle.has(key) && !isWaapiAnimationStyleOwned(element, key)) {
        reconcileStyle(element, key, undefined, journal);
      }
    }
  }

  for (const [key, value] of nextStyle) reconcileStyle(element, key, value, journal);

  if (!reconcileChildren) return;

  const desiredChildren = node.children ?? [];

  for (let index = 0; index < desiredChildren.length; index += 1) {
    const desired = desiredChildren[index];
    const current: Node | null = index < element.childNodes.length ? element.childNodes[index] : null;
    if (typeof desired === 'string') {
      if (isTextNode(current, element)) {
        if (current.data !== desired) {
          const previous = current.data;
          journal.mutate(
            () => {
              current.data = desired;
            },
            () => {
              current.data = previous;
            },
          );
        }
        continue;
      }

      const text = element.ownerDocument.createTextNode(desired);
      journal.mutate(
        () => element.insertBefore(text, current ?? null),
        () => text.remove(),
      );
      continue;
    }

    const existing = findElementCandidate(element, index, desired);
    const candidate = existing ?? createSvgElement(element.ownerDocument, desired);
    if (existing === undefined) {
      journal.mutate(
        () => element.insertBefore(candidate, current ?? null),
        () => candidate.remove(),
      );
      continue;
    }
    if (candidate !== current) {
      moveNode(element, candidate, current ?? null, journal);
    }

    reconcileElement(candidate, desired, journal);
  }

  truncateChildren(element, desiredChildren.length, journal);
};

/** 判断既有 SVG DOM 子树是否与目标描述节点完全匹配（用于 adopt 模式校验） */
export const doesDescriptorMatchElement = (element: SVGElement, node: SvgNode, root: boolean): boolean => {
  if (element.localName !== node.tag) return false;

  for (const [key, value] of Object.entries(node.attrs)) {
    if (value !== undefined && element.getAttribute(key) !== String(value)) return false;
  }

  if (!root) {
    const expectedAttributes = Object.entries(node.attrs).filter(([, value]) => value !== undefined).length;
    const actualAttributes = element.getAttributeNames().filter(key => key !== 'style').length;
    if (expectedAttributes !== actualAttributes) return false;
  }

  const expectedStyles = Object.entries(node.style ?? {}).filter(([, value]) => value !== undefined && value !== null);
  if (expectedStyles.some(([key, value]) => element.style.getPropertyValue(key) !== String(value))) return false;
  if (!root && element.style.length !== expectedStyles.length) return false;

  const children = node.children ?? [];
  const actualChildren = Array.from(element.childNodes);
  if (actualChildren.length !== children.length) return false;

  return children.every((child, index) => {
    const actual = actualChildren[index];
    if (typeof child === 'string') return actual.nodeType === actual.TEXT_NODE && actual.textContent === child;

    return isSvgElement(actual, element) && doesDescriptorMatchElement(actual, child, false);
  });
};

/** 收集描述节点显式声明的属性名集合，用于保护宿主外部属性 */
export const descriptorOwnedAttributes = (node: SvgNode): Set<string> =>
  new Set(Object.entries(node.attrs).flatMap(([key, value]) => (value === undefined ? [] : [key])));

/** 收集描述节点显式声明的内联样式键集合，用于保护宿主外部样式 */
export const descriptorOwnedStyles = (node: SvgNode): Set<string> =>
  new Set(
    Object.entries(node.style ?? {}).flatMap(([key, value]) => (value === undefined || value === null ? [] : [key])),
  );
