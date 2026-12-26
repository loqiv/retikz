import type { SceneRuntimeSnapshot } from '../scene-frame';

/** 按资源地址从渲染器生命周期图片缓存中读取已就绪图像 */
export type CanvasImageResolver = (href: string) => CanvasImageSource | null;

/** 候选提交阶段的图片资源事务句柄 */
type CanvasImageStage = Readonly<{
  /** 仅读取当前候选提交声明的图片资源 */
  getImage: CanvasImageResolver;
  /** 提交候选图片引用集合并在已就绪时触发重绘 */
  commit: () => void;
  /** 回滚到旧引用集合并释放仅由候选引入的图片 */
  rollback: () => void;
  /** 提交成功后释放不再被引用的旧图片 */
  dispose: () => void;
}>;

/** Canvas 图片缓存的读取、暂存与释放协议 */
type CanvasImageLoader = Readonly<{
  /** 读取已提交的图片缓存 */
  getImage: CanvasImageResolver;
  /** 为候选图片地址集合建立事务式引用 */
  stage: (hrefs: ReadonlySet<string>) => CanvasImageStage;
  /** 释放整个渲染器生命周期的图片缓存 */
  dispose: () => void;
}>;

/** 创建渲染器生命周期图片缓存，并在已引用图片加载完成时请求重绘 */
export const createCanvasImageLoader = (onReady: () => void): CanvasImageLoader => {
  const entries = new Map<string, Readonly<{ image: HTMLImageElement; loaded: () => boolean }>>();
  let isActive = true;
  let committed = new Set<string>();

  const loadImageIfAbsent = (href: string): void => {
    if (entries.has(href) || typeof Image === 'undefined') return;

    const image = new Image();
    let loaded = false;
    image.onload = () => {
      loaded = true;
      if (isActive && committed.has(href)) onReady();
    };
    image.onerror = () => undefined;
    entries.set(href, Object.freeze({ image, loaded: () => loaded }));
    image.src = href;
  };

  const getImage: CanvasImageResolver = href => {
    loadImageIfAbsent(href);
    const entry = entries.get(href);
    return entry?.loaded() === true ? entry.image : null;
  };

  const release = (href: string): void => {
    const entry = entries.get(href);
    if (entry === undefined) return;

    entry.image.onload = null;
    entry.image.onerror = null;
    entries.delete(href);
  };

  return Object.freeze({
    getImage,
    stage: hrefs => {
      const created = new Set<string>();
      const requestedBeforeReady = new Set<string>();
      const previous = new Set(committed);

      try {
        for (const href of hrefs) {
          if (!entries.has(href)) created.add(href);
          loadImageIfAbsent(href);
        }
      } catch (cause) {
        for (const href of created) if (!committed.has(href)) release(href);
        throw cause;
      }

      let didCommit = false;
      let didRollback = false;

      return Object.freeze({
        getImage: (href: string) => {
          if (!hrefs.has(href)) return null;

          const image = getImage(href);
          if (image === null && entries.has(href)) requestedBeforeReady.add(href);

          return image;
        },
        commit: () => {
          if (didCommit || didRollback) return;

          didCommit = true;
          committed = new Set(hrefs);
          if (
            isActive &&
            [...requestedBeforeReady].some(href => committed.has(href) && entries.get(href)?.loaded() === true)
          ) {
            onReady();
          }
        },
        rollback: () => {
          if (didRollback) return;

          didRollback = true;
          if (didCommit) committed = previous;

          for (const href of created) if (!committed.has(href)) release(href);
        },
        dispose: () => {
          if (!didCommit || didRollback) return;
          for (const href of previous) if (!committed.has(href)) release(href);
        },
      });
    },
    dispose: () => {
      if (!isActive) return;

      isActive = false;

      for (const { image } of entries.values()) {
        image.onload = null;
        image.onerror = null;
      }

      entries.clear();
      committed.clear();
    },
  });
};

/** 收集当前场景引用的全部图片填充资源地址 */
export const collectCanvasImageHrefs = (snapshot: SceneRuntimeSnapshot): ReadonlySet<string> =>
  new Set(
    snapshot.scene.resources.paints.flatMap(resource => (resource.spec.kind === 'image' ? [resource.spec.href] : [])),
  );
