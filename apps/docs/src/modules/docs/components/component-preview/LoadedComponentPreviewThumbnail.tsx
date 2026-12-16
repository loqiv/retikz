import { AnimationModeProvider } from '@retikz/react';
import type { FC, ReactNode } from 'react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useComponentPreviewStore } from '@/modules/docs/store';

import { PreviewThemeBoundary } from './context-bar';
import { usePreviewDemoModule } from './hooks';
import { DemoRenderer } from './preview-panel';
import { PreviewErrorBoundary } from './PreviewErrorBoundary';
import { resolveDemoKey } from './registry';
import { usePreviewTheme } from './theme';

type LoadedThumbnailProps = {
  /** 主 demo 名称 */
  name: string;
  /** 当前文档或上下文路由分段 */
  segments: Array<string>;
  /** 模块加载中显示的占位节点 */
  loading: ReactNode;
};

/** 仅在缩略图接近视口后加载并渲染 canonical demo */
const LoadedComponentPreviewThumbnail: FC<LoadedThumbnailProps> = props => {
  const { name, segments, loading } = props;
  const { i18n } = useTranslation();
  const language = (i18n.resolvedLanguage ?? 'zh').startsWith('zh') ? 'zh' : 'en';
  const key = resolveDemoKey(segments, name, language);
  const moduleState = usePreviewDemoModule(key);
  const module = moduleState.status === 'ready' ? moduleState.module : undefined;
  const rendererMode = useComponentPreviewStore(state => state.rendererMode);
  const animationMode = useComponentPreviewStore(state => state.animationMode);
  const themeMode = useComponentPreviewStore(state => state.themeMode);
  const theme = usePreviewTheme(undefined, themeMode);
  const Component = useMemo<FC | undefined>(() => {
    const canonicalRender = module?.previewSource?.canonicalRender;
    if (canonicalRender) return () => canonicalRender();
    return module?.default;
  }, [module]);

  return (
    <PreviewErrorBoundary key={key}>
      {Component ? (
        <PreviewThemeBoundary themeMode={themeMode} className="flex h-full w-full items-center justify-center">
          <AnimationModeProvider mode={animationMode}>
            <DemoRenderer Component={Component} rendererMode={rendererMode} theme={theme} />
          </AnimationModeProvider>
        </PreviewThemeBoundary>
      ) : moduleState.status === 'loading' ? (
        loading
      ) : moduleState.status === 'error' ? (
        <span data-demo-error className="text-xs text-destructive">
          Failed to load demo {name}
        </span>
      ) : (
        <span data-demo-error className="text-xs text-muted-foreground">
          Demo <code>{name}</code> not found
        </span>
      )}
    </PreviewErrorBoundary>
  );
};

export default LoadedComponentPreviewThumbnail;
