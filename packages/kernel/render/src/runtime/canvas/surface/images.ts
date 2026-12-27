import type { PaintResource } from '@retikz/core';

const EMPTY_IMAGE_HREFS: ReadonlySet<string> = new Set();
const EMPTY_IMAGE_STAGE: CanvasImageStage = {
  getImage: () => null,
  commit: () => undefined,
  rollback: () => undefined,
  dispose: () => undefined,
};

/** 按资源地址从渲染器生命周期图片缓存中读取已就绪图像 */
export type CanvasImageResolver = (href: string) => CanvasImageSource | null;

/** 候选提交阶段的图片资源事务句柄 */
export type CanvasImageStage = {
  /** 仅读取当前候选提交声明的图片资源 */
  getImage: CanvasImageResolver;
  /** 提交候选图片引用集合并在已就绪时触发重绘 */
  commit: () => void;
  /** 回滚到旧引用集合并释放仅由候选引入的图片 */
  rollback: () => void;
  /** 提交成功后释放不再被引用的旧图片 */
  dispose: () => void;
};

type ImageCacheEntry = {
  image: HTMLImageElement;
  loaded: () => boolean;
};

/** 渲染器生命周期图片资源缓存器，负责事务式引用管理并在已引用图片就绪时请求重绘 */
export class CanvasImageLoader {
  private readonly entries = new Map<string, ImageCacheEntry>();
  private isActive = true;
  private committed: ReadonlySet<string> = EMPTY_IMAGE_HREFS;

  constructor(private readonly onReady: () => void) {}

  /** 仅从缓存中同步读取已就绪的图片，不触发新的网络加载 */
  getImage(href: string): CanvasImageSource | null {
    const entry = this.entries.get(href);
    return entry?.loaded() === true ? entry.image : null;
  }

  /** 读取已就绪的图片缓存，尚未缓存时发起异步加载 */
  ensureImage(href: string): CanvasImageSource | null {
    this.loadImageIfAbsent(href);
    return this.getImage(href);
  }

  /** 为候选图片地址集合建立事务式资源引用；前后均无图片资源时零分配复用静态空阶段 */
  stage(hrefs: ReadonlySet<string>): CanvasImageStage {
    if (hrefs.size === 0 && this.committed.size === 0) return EMPTY_IMAGE_STAGE;

    const created = new Set<string>();
    const requestedBeforeReady = new Set<string>();
    const previous = this.committed;

    try {
      for (const href of hrefs) {
        if (!this.entries.has(href)) created.add(href);
        this.loadImageIfAbsent(href);
      }
    } catch (cause) {
      for (const href of created) if (!this.committed.has(href)) this.release(href);
      throw cause;
    }

    let didCommit = false;
    let didRollback = false;

    return {
      getImage: (href: string) => {
        if (!hrefs.has(href)) return null;

        const image = this.ensureImage(href);
        if (image === null && this.entries.has(href)) requestedBeforeReady.add(href);

        return image;
      },
      commit: () => {
        if (didCommit || didRollback) return;

        didCommit = true;
        this.committed = hrefs;
        if (this.isActive) {
          for (const href of requestedBeforeReady) {
            if (this.committed.has(href) && this.entries.get(href)?.loaded() === true) {
              const { onReady } = this;
              onReady();
              break;
            }
          }
        }
      },
      rollback: () => {
        if (didRollback) return;

        didRollback = true;
        if (didCommit) this.committed = previous;

        for (const href of created) if (!this.committed.has(href)) this.release(href);
      },
      dispose: () => {
        if (!didCommit || didRollback) return;
        for (const href of previous) if (!this.committed.has(href)) this.release(href);
      },
    };
  }

  /** 释放整个渲染器生命周期的图片缓存 */
  dispose(): void {
    if (!this.isActive) return;

    this.isActive = false;

    for (const { image } of this.entries.values()) {
      image.onload = null;
      image.onerror = null;
    }

    this.entries.clear();
    this.committed = EMPTY_IMAGE_HREFS;
  }

  private loadImageIfAbsent(href: string): void {
    if (this.entries.has(href) || typeof Image === 'undefined') return;

    const image = new Image();
    let loaded = false;
    image.onload = () => {
      loaded = true;
      if (this.isActive && this.committed.has(href)) {
        const { onReady } = this;
        onReady();
      }
    };
    image.onerror = () => undefined;
    this.entries.set(href, { image, loaded: () => loaded });
    image.src = href;
  }

  private release(href: string): void {
    const entry = this.entries.get(href);
    if (entry === undefined) return;

    entry.image.onload = null;
    entry.image.onerror = null;
    this.entries.delete(href);
  }
}

/** 收集当前场景引用的全部图片填充资源地址 */
export const collectCanvasImageHrefs = (paints: ReadonlyArray<PaintResource>): ReadonlySet<string> => {
  if (paints.length === 0) return EMPTY_IMAGE_HREFS;

  let hrefs: Set<string> | undefined;
  for (const resource of paints) {
    if (resource.spec.kind === 'image') {
      hrefs ??= new Set();
      hrefs.add(resource.spec.href);
    }
  }
  return hrefs ?? EMPTY_IMAGE_HREFS;
};
