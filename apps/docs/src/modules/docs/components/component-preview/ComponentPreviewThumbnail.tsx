import type { FC } from 'react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';

import { cn } from '@/lib';
import { useDocLocation } from '@/modules/docs/layout/useDocLocation';
import { docPathSegments } from '@/modules/docs/layout/utils';

import { useDemoLocationContext } from './context/useDemoLocationContext';
import type { ComponentPreviewFiles } from './types';
import { normalizeComponentPreviewFiles } from './utils/preview-files';

const LoadedThumbnail = lazy(() => import('./LoadedComponentPreviewThumbnail'));

export type ComponentPreviewThumbnailProps = {
  /** 主 demo 与附加源码文件配置 */
  files: ComponentPreviewFiles;
  /** 缩略图容器附加样式 */
  className?: string;
};

/** 静态缩略图轻量外壳：首帧即稳定输出占位与 demo 标识，接近视口后懒加载实际渲染宿主与 demo 模块 */
export const ComponentPreviewThumbnail: FC<ComponentPreviewThumbnailProps> = props => {
  const { files, className } = props;
  const { name } = useMemo(() => normalizeComponentPreviewFiles(files), [files]);
  const location = useDocLocation();
  const contextSegments = useDemoLocationContext();
  const segments = useMemo(
    () => contextSegments ?? (location ? docPathSegments(location) : null),
    [contextSegments, location],
  );
  const canRender = Boolean(location && segments);
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (!canRender || ready || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        setReady(true);
        observer.disconnect();
      },
      { rootMargin: '600px 0px' },
    );
    if (host.current) observer.observe(host.current);

    return () => observer.disconnect();
  }, [canRender, ready]);

  if (!canRender || !segments) return null;

  const loadingPlaceholder = (
    <span
      data-slot="component-preview-thumbnail-loading"
      className="h-full w-full animate-pulse rounded-md bg-muted/40"
      aria-hidden
    />
  );

  return (
    <div
      ref={host}
      data-slot="component-preview-thumbnail"
      data-demo-name={name}
      data-demo-render
      data-thumbnail-viewport={ready ? 'ready' : 'pending'}
      className={cn(
        'flex aspect-2/1 w-full items-center justify-center overflow-hidden bg-muted/20 p-4 pointer-events-none select-none',
        '[&_canvas]:max-h-full [&_canvas]:max-w-full [&_svg]:max-h-full [&_svg]:max-w-full',
        className,
      )}
    >
      {ready ? (
        <Suspense fallback={loadingPlaceholder}>
          <LoadedThumbnail name={name} segments={segments} loading={loadingPlaceholder} />
        </Suspense>
      ) : (
        loadingPlaceholder
      )}
    </div>
  );
};
