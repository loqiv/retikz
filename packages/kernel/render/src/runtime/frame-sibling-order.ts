import { RetikzRenderError, RetikzRenderErrorCode } from '../error';

const invalidSibling = (message: string): never => {
  throw new RetikzRenderError(RetikzRenderErrorCode.RuntimeScenePatchInvalid, message);
};

/** 同批结构变化只建立一次兄弟链，顺序在准备完毕后一次性投影 */
export class FrameSiblingOrder {
  private readonly links = new Map<string, { previous?: string; next?: string }>();
  private first?: string;
  private last?: string;

  constructor(initialKeys: Iterable<string>) {
    for (const key of initialKeys) this.insert(key);
  }

  /** 移除指定兄弟键 */
  remove(key: string): void {
    const link = this.links.get(key) ?? invalidSibling('Missing sibling');
    if (link.previous) this.links.get(link.previous)!.next = link.next;
    else this.first = link.next;
    if (link.next) this.links.get(link.next)!.previous = link.previous;
    else this.last = link.previous;
    this.links.delete(key);
  }

  /** 将键插入指定锚点之前；省略锚点时追加至末尾 */
  insert(key: string, before?: string): void {
    const anchor =
      before === undefined ? undefined : (this.links.get(before) ?? invalidSibling('Invalid sibling anchor'));
    const previous = anchor ? anchor.previous : this.last;
    this.links.set(key, { previous, next: before });
    if (previous) this.links.get(previous)!.next = key;
    else this.first = key;
    if (anchor) anchor.previous = key;
    else this.last = key;
  }

  /** 按当前链表顺序遍历全部兄弟键 */
  *keys(): IterableIterator<string> {
    for (let key = this.first; key !== undefined; key = this.links.get(key)!.next) yield key;
  }
}
