import type { IRScene, CompositeArtifact } from '@retikz/core';
import { isObjectPropertiesEqual } from '@retikz/foundation';
import type { CompileResult, ReconcilerDiagnostic } from '@retikz/reconciler';
import type { AnimationControls } from '@retikz/render/animation';
import type { InputRendererFactory, InputRenderRuntimeConfig, RenderTarget } from '@retikz/render/runtime';
import { mergeRenderHandlers } from '@retikz/render/runtime';
import type {
  InputScene,
  LayerReconcilerOptions,
  SceneNormalizationResult,
  ProcessOptions,
  SceneOptions,
  SceneViewOptions,
} from '@retikz/vanilla';
import { bindInputCompileOptions, isInputScene, normalizeScene, SceneRuntime, compileToScene } from '@retikz/vanilla';
import { createDomRenderTarget } from '@retikz/vanilla/dom';
import type { CSSProperties, FC, ReactNode, Ref } from 'react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import type { ScopeStyleProps } from '../components';
import { Scope } from '../components';
import { KernelDisplayName } from '../shared';
import {
  mergeThemeDefinitions,
  mergeThemeOverlays,
  useDefaultAnimationEnabled,
  useRendererMode,
  useTheme,
  useThemeDefinitions,
} from './context';
import { convertReactToInputSceneWithHandlers } from './convert';
import { buildElementBatch } from './element-batch';
import { EMPTY_HYDRATION_HANDLERS } from './hydration';
import { LayoutOutput } from './render/LayoutOutput';

/** 规范化可省略的布尔执行开关，避免 `undefined` 与 `false` 互相切换时重建会话 */
const canonicalizeReconcilerOptions = (reconciler: LayerReconcilerOptions | undefined) => ({
  ...reconciler,
  shouldCaptureArtifacts: reconciler?.shouldCaptureArtifacts === true,
});

/** React 场景声明与提交生命周期的适配属性 */
type LayoutAdapterProps = (
  | {
      /** 完整的持久化场景 */
      ir: IRScene;
      children?: never;
      rootScope?: never;
    }
  | {
      ir?: never;
      /** 通过 JSX 声明的图形内容 */
      children: ReactNode;
      /** JSX 子图的隐式根 Scope 覆盖 */
      rootScope?: ScopeStyleProps;
    }
) & {
  /** 宿主 className */
  className?: string;
  /** 宿主内联样式 */
  style?: CSSProperties;
  /** 动画控制器出口 */
  animationRef?: Ref<AnimationControls | null>;
  /** 编译附加产物成功提交后的通知；需通过 `reconciler={{ shouldCaptureArtifacts: true }}` 显式开启，未开启时不触发 */
  onArtifacts?: (artifacts: ReadonlyArray<CompositeArtifact>) => void;
  /** Core 完整编译结果通知 */
  onCompileResult?: (result: CompileResult) => void;
  /** 接收协调器的结构化诊断 */
  onDiagnostic?: (diagnostic: ReconcilerDiagnostic) => void;
};

/** React Layout 的公开属性 */
export type LayoutProps = Omit<SceneOptions, 'children'> & SceneViewOptions & LayoutAdapterProps;

/**
 * 绘图容器
 * @description 将 JSX 子图元或完整 IR 渲染为 SVG 或 Canvas，必须选择一种输入
 */
export const Layout: FC<LayoutProps> = props => {
  const ambientThemeDefinitions = useThemeDefinitions();
  const contextRenderer = useRendererMode();
  const ambientTheme = useTheme();

  const {
    ir,
    children,
    rootScope,
    theme,
    authoring,
    handlers,
    width,
    height,
    viewBox,
    renderer = contextRenderer ?? 'svg',
    animate: explicitAnimate,
    snapshotAt,
    compile,
    reconciler,
    animations,
    idPrefix,
    className,
    style,
    animationRef,
    onArtifacts,
    onCompileResult,
    onDiagnostic,
  } = props;

  const animate = useDefaultAnimationEnabled(explicitAnimate);

  const jsxConversion = useMemo(() => {
    if (ir !== undefined) return undefined;
    return convertReactToInputSceneWithHandlers(
      rootScope?.defaults === undefined ? children : <Scope defaults={rootScope.defaults}>{children}</Scope>,
    );
  }, [children, ir, rootScope]);

  const preparedScene = useMemo<InputScene | IRScene>(() => {
    let scene: InputScene | IRScene;
    if (ir !== undefined) {
      scene = ir;
    } else {
      const input = jsxConversion!.scene;
      scene = authoring === undefined ? input : { ...input, authoring };
    }

    const mergedTheme = mergeThemeOverlays(ambientTheme, scene.theme, theme);
    const themed =
      mergedTheme === undefined || (scene.theme?.name === mergedTheme.name && scene.theme?.mode === mergedTheme.mode)
        ? scene
        : { ...scene, theme: mergedTheme };
    const viewed = viewBox === undefined ? themed : { ...themed, viewBox };
    if (animations === undefined) return viewed;

    return {
      ...viewed,
      animations: viewed.animations === undefined ? animations : [...viewed.animations, ...animations],
    };
  }, [ambientTheme, animations, authoring, ir, jsxConversion, theme, viewBox]);

  const options = useMemo<ProcessOptions>(
    () => ({
      reconciler,
      compile:
        ambientThemeDefinitions === undefined
          ? compile
          : {
              ...compile,
              themeDefinitions: mergeThemeDefinitions(ambientThemeDefinitions, compile?.themeDefinitions),
            },
    }),
    [ambientThemeDefinitions, compile, reconciler],
  );
  const rawId = useId();
  const resolvedIdPrefix = idPrefix ?? rawId.replace(/[^a-zA-Z0-9]/g, '');
  const resolvedHandlers = useMemo(() => {
    if (ir !== undefined) return handlers ?? EMPTY_HYDRATION_HANDLERS;
    const collected = jsxConversion!.handlers;
    if (handlers === undefined) return collected;
    if (collected === EMPTY_HYDRATION_HANDLERS) return handlers;
    return mergeRenderHandlers({
      handlerContributions: [
        { registration: 0, handlers: collected },
        { registration: 1, handlers },
      ],
    });
  }, [handlers, ir, jsxConversion]);

  const svgRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasWidth = renderer === 'canvas' ? width : undefined;
  const canvasHeight = renderer === 'canvas' ? height : undefined;
  const renderConfig = useMemo<InputRenderRuntimeConfig>(
    () => ({
      animation: { enabled: animate, snapshotAt },
      handlerContributions: [{ registration: 0, handlers: resolvedHandlers }],
      canvas: renderer === 'canvas' ? { width: canvasWidth, height: canvasHeight } : undefined,
    }),
    [animate, snapshotAt, resolvedHandlers, renderer, canvasWidth, canvasHeight],
  );
  const [frame, setFrame] = useState<{ result: CompileResult; hasCommitted: boolean; animation?: AnimationControls }>(
    () => ({
      result: compileToScene(preparedScene, { compile: options.compile }),
      hasCommitted: false,
    }),
  );
  const activeSessionRef = useRef<{
    runtime: SceneRuntime;
    preparedScene: InputScene | IRScene;
    normalized: Pick<SceneNormalizationResult, 'ir' | 'contributions' | 'runtimeInputs'>;
    options: ProcessOptions;
    host: HTMLCanvasElement | SVGSVGElement;
    config: { current: InputRenderRuntimeConfig };
  }>();

  useEffect(
    () => () => {
      activeSessionRef.current?.runtime.dispose();
      activeSessionRef.current = undefined;
    },
    [],
  );

  useEffect(() => {
    const previous = activeSessionRef.current;
    let session: SceneRuntime;
    let rendererInput: InputRendererFactory;
    if (renderer === 'svg') {
      const host = svgRef.current;
      if (!host) return;
      rendererInput = { backend: 'svg', host, immutableOptions: { backend: 'svg', idPrefix: resolvedIdPrefix } };
    } else {
      const host = canvasRef.current;
      if (!host) return;
      rendererInput = { backend: 'canvas', host, immutableOptions: { backend: 'canvas', idPrefix: resolvedIdPrefix } };
    }
    const { host } = rendererInput;
    const isInput = isInputScene(preparedScene);
    if (
      !previous ||
      previous.host !== host ||
      !isObjectPropertiesEqual(
        canonicalizeReconcilerOptions(previous.options.reconciler),
        canonicalizeReconcilerOptions(options.reconciler),
      )
    ) {
      const config = { current: renderConfig };
      let target: RenderTarget;
      const normalized = isInput ? normalizeScene(preparedScene) : { ir: preparedScene, contributions: [] };
      const runtimeOptions = {
        ...options,
        createTarget: () => {
          target = createDomRenderTarget(rendererInput, () => config.current);
          return target.target;
        },
      };
      const runtime = new SceneRuntime(normalized.ir, {
        ...runtimeOptions,
        bindings: isInput ? normalized : undefined,
      });
      previous?.runtime.dispose();
      activeSessionRef.current = { runtime, preparedScene, normalized, options, host, config };
      const publish = () =>
        setFrame({
          result: runtime.current.compilation.result,
          hasCommitted: true,
          animation: target.read().animation,
        });
      session = runtime;
      runtime.subscribe(publish);
      publish();
    } else {
      // 扩展数组按定义引用比较；Composite 输入是与 Source 配对的不透明句柄，按身份比较
      session = previous.runtime;
      const sameInput =
        previous.preparedScene === preparedScene &&
        previous.options.compile?.compositeInputs === options.compile?.compositeInputs &&
        isObjectPropertiesEqual(previous.options.compile, options.compile, { depth: 2 });
      if (sameInput && previous.config.current === renderConfig) return;
      const priorConfig = previous.config.current;
      previous.config.current = renderConfig;
      try {
        const normalized =
          previous.preparedScene === preparedScene
            ? previous.normalized
            : isInput
              ? normalizeScene(preparedScene)
              : { ir: preparedScene, contributions: [] };
        if (sameInput) previous.runtime.updateTarget();
        else {
          const batch =
            options.reconciler?.mode === 'incremental' &&
            !options.compile?.compositeInputs &&
            !previous.options.compile?.compositeInputs &&
            isObjectPropertiesEqual(previous.options.compile, options.compile, { depth: 2 }) &&
            isObjectPropertiesEqual(previous.normalized.contributions, normalized.contributions, { depth: 2 })
              ? buildElementBatch(
                  previous.runtime,
                  previous.normalized.ir,
                  normalized.ir,
                  previous.normalized.runtimeInputs,
                  normalized.runtimeInputs,
                )
              : undefined;
          if (batch === undefined)
            previous.runtime.replace(
              normalized.ir,
              bindInputCompileOptions(normalized.ir, isInput ? normalized : undefined, options.compile),
            );
          else if (batch.patched.length) previous.runtime.update(batch);
          else if (priorConfig !== renderConfig) previous.runtime.updateTarget();
        }
        activeSessionRef.current = { ...previous, normalized, preparedScene, options };
      } catch {
        previous.config.current = priorConfig;
        // Vanilla 保留最后一次成功结果，失败不发布新帧
      }
    }

    if (!onDiagnostic) return;
    for (const diagnostic of session.diagnostics()) {
      try {
        onDiagnostic(diagnostic);
      } catch (cause) {
        if (__DEV__) console.warn('[retikz] <Layout> onDiagnostic callback failed', cause);
      }
    }
  }, [preparedScene, options, onDiagnostic, renderConfig, renderer, resolvedIdPrefix]);

  return (
    <LayoutOutput
      key={`${renderer}:${resolvedIdPrefix}`}
      result={frame.result}
      backend={renderer}
      canvasRef={canvasRef}
      svgRef={svgRef}
      animation={frame.animation}
      width={width}
      height={height}
      className={className}
      style={style}
      animationRef={animationRef}
      onArtifacts={frame.hasCommitted && reconciler?.shouldCaptureArtifacts === true ? onArtifacts : undefined}
      onCompileResult={frame.hasCommitted ? onCompileResult : undefined}
    />
  );
};
Layout.displayName = KernelDisplayName.Layout;
