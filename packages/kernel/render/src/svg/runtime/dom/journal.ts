import { runBestEffortCleanup } from '../../../_runtime';
import { isTextNode } from '../../../_shared';
import type { SvgNode } from '../../emit';
import type { SvgDomNodeVisitor } from './element';
import { createSvgElement, getDescriptorMatchKey, getElementMatchKey, isSvgElement } from './element';

const EMPTY_STRING_SET: ReadonlySet<string> = new Set();

type ReconcileElementOptions = {
  preserveExternalAttributes?: boolean;
  previouslyOwnedAttributes?: ReadonlySet<string>;
  previouslyOwnedStyles?: ReadonlySet<string>;
  reconcileChildren?: boolean;
  /** 对账或新建每个元素节点后触发的访问钩子（用于单趟收集动画元素） */
  onNode?: SvgDomNodeVisitor;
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

  /** 将节点可逆移动或插入到指定父节点及参照子节点之前 */
  moveNode(parent: Node, node: Node, before: Node | null): void {
    const previousParent = node.parentNode;
    const previousNext = node.nextSibling;
    this.mutate(
      () => parent.insertBefore(node, before),
      () => {
        if (previousParent === null) node.parentNode?.removeChild(node);
        else previousParent.insertBefore(node, previousNext);
      },
    );
  }

  /** 从尾部逆向可逆移除父节点下标 `count` 之后的全部子节点，避免数组型 `childNodes` 正向搬移退化为 O(K²) */
  truncateChildren(parent: Node, count: number): void {
    while (parent.childNodes.length > count) {
      const child = parent.lastChild!;
      this.mutate(
        () => parent.removeChild(child),
        () => parent.appendChild(child),
      );
    }
  }

  /** 移除包装节点下除目标子元素外的多余节点，并将删除记录到当前日志 */
  pruneOtherChildren(parent: SVGElement, desiredChild: SVGElement): void {
    if (parent.childNodes.length === 1 && parent.firstChild === desiredChild) return;

    for (const child of Array.from(parent.childNodes)) {
      if (child === desiredChild) continue;
      const next = child.nextSibling;
      this.mutate(
        () => child.remove(),
        () => parent.insertBefore(child, next),
      );
    }
  }

  /** 将描述节点原地同步到既有 SVG 元素，并将全部变更记录到当前日志以便回滚 */
  reconcileElement(element: SVGElement, node: SvgNode, options: ReconcileElementOptions = {}): void {
    const {
      preserveExternalAttributes = false,
      previouslyOwnedAttributes = EMPTY_STRING_SET,
      previouslyOwnedStyles = EMPTY_STRING_SET,
      reconcileChildren = true,
      onNode,
    } = options;

    this.reconcileAttributes(element, node.attrs, preserveExternalAttributes ? previouslyOwnedAttributes : undefined);
    this.reconcileStyles(element, node.style, preserveExternalAttributes ? previouslyOwnedStyles : undefined);

    onNode?.(node, element);

    if (!reconcileChildren) return;

    const desiredChildren = node.children ?? [];
    const childOptions: ReconcileElementOptions | undefined = onNode === undefined ? undefined : { onNode };
    let suffixByKey: Map<string, Array<SVGElement>> | undefined;

    for (let index = 0; index < desiredChildren.length; index += 1) {
      const desired = desiredChildren[index];
      const current: Node | null = index < element.childNodes.length ? element.childNodes[index] : null;
      if (typeof desired === 'string') {
        if (isTextNode(current, element)) {
          if (current.data !== desired) {
            const previous = current.data;
            this.mutate(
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
        this.mutate(
          () => element.insertBefore(text, current),
          () => text.remove(),
        );
        continue;
      }

      const key = getDescriptorMatchKey(desired);
      const compositeKey = key === undefined ? undefined : `${desired.tag}\0${key}`;
      let existing: SVGElement | undefined;
      if (isSvgElement(current, element) && current.localName === desired.tag) {
        if (compositeKey === undefined) {
          existing = current;
        } else if (getElementMatchKey(current) === key) {
          existing = current;
          const bucket = suffixByKey?.get(compositeKey);
          if (bucket?.[0] === current) bucket.shift();
        }
      }

      if (existing === undefined && compositeKey !== undefined) {
        if (suffixByKey === undefined) {
          suffixByKey = new Map();
          for (let scan = index; scan < element.childNodes.length; scan += 1) {
            const sibling = element.childNodes[scan];
            if (!isSvgElement(sibling, element)) continue;
            const siblingKey = getElementMatchKey(sibling);
            if (siblingKey === undefined) continue;
            const siblingCompositeKey = `${sibling.localName}\0${siblingKey}`;
            const bucket = suffixByKey.get(siblingCompositeKey);
            if (bucket === undefined) suffixByKey.set(siblingCompositeKey, [sibling]);
            else bucket.push(sibling);
          }
        }
        existing = suffixByKey.get(compositeKey)?.shift();
      }

      if (existing === undefined) {
        const created = createSvgElement(element.ownerDocument, desired, onNode);
        this.mutate(
          () => element.insertBefore(created, current),
          () => created.remove(),
        );
        continue;
      }

      if (existing !== current) {
        this.moveNode(element, existing, current);
      }

      this.reconcileElement(existing, desired, childOptions);
    }

    this.truncateChildren(element, desiredChildren.length);
  }

  /** 同步元素的属性集合（单遍遍历避免多余中间数组；传入 `preservedOwned` 时仅清理曾托管属性以保护外部属性） */
  private reconcileAttributes(
    element: SVGElement,
    attrs: SvgNode['attrs'],
    preservedOwned: ReadonlySet<string> | undefined,
  ): void {
    if (preservedOwned !== undefined) {
      for (const key of preservedOwned) {
        if (Reflect.get(attrs, key) === undefined) this.reconcileAttribute(element, key, undefined);
      }
    } else {
      for (const key of element.getAttributeNames()) {
        if (key !== 'style' && Reflect.get(attrs, key) === undefined) this.reconcileAttribute(element, key, undefined);
      }
    }

    for (const [key, value] of Object.entries(attrs)) {
      if (value !== undefined) this.reconcileAttribute(element, key, String(value));
    }
  }

  /** 同步元素的内联样式集合；无目标样式且宿主无待清理样式时零分配短路 */
  private reconcileStyles(
    element: SVGElement,
    style: SvgNode['style'],
    preservedOwned: ReadonlySet<string> | undefined,
  ): void {
    if (style === undefined) {
      if (preservedOwned !== undefined) {
        for (const key of preservedOwned) this.reconcileStyle(element, key, undefined);
      } else {
        for (let index = element.style.length - 1; index >= 0; index -= 1) {
          this.reconcileStyle(element, element.style.item(index), undefined);
        }
      }
      return;
    }

    if (preservedOwned !== undefined) {
      for (const key of preservedOwned) {
        const next: unknown = Reflect.get(style, key);
        if (next === undefined || next === null) this.reconcileStyle(element, key, undefined);
      }
    } else {
      for (let index = element.style.length - 1; index >= 0; index -= 1) {
        const key = element.style.item(index);
        const next: unknown = Reflect.get(style, key);
        if (next === undefined || next === null) this.reconcileStyle(element, key, undefined);
      }
    }

    for (const [key, value] of Object.entries(style)) {
      if (value !== undefined && value !== null) this.reconcileStyle(element, key, String(value));
    }
  }

  /** 为单个由渲染器托管的属性记录可逆更新 */
  private reconcileAttribute(element: SVGElement, key: string, value: string | undefined): void {
    const previous = element.getAttribute(key);
    if (previous === value || (previous === null && value === undefined)) return;

    this.mutate(
      () => (value === undefined ? element.removeAttribute(key) : element.setAttribute(key, value)),
      () => (previous === null ? element.removeAttribute(key) : element.setAttribute(key, previous)),
    );
  }

  /** 为单个由渲染器托管的内联样式属性记录可逆更新 */
  private reconcileStyle(element: SVGElement, key: string, value: string | undefined): void {
    const previous = element.style.getPropertyValue(key);
    if (previous === (value ?? '')) return;

    this.mutate(
      () => (value === undefined ? element.style.removeProperty(key) : element.style.setProperty(key, value)),
      () => (previous.length === 0 ? element.style.removeProperty(key) : element.style.setProperty(key, previous)),
    );
  }
}
