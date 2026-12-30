import { mergeThemes } from '@retikz/core';
import type { CompositeArtifact, IRScene, IRTheme } from '@retikz/core';
import { isJsonStructurallyEqual, isObjectPropertiesEqual } from '@retikz/foundation';
import type { CompileResult, ReconcilerDiagnostic } from '@retikz/reconciler';
import { mergeRenderHandlers } from '@retikz/render';
import type {
  AnimationControls,
  InputRenderHost,
  InputRenderRuntimeConfig,
  RenderTarget,
  RenderWarning,
} from '@retikz/render';
import type {
  InputScene,
  SceneNormalizationResult,
  ProcessOptions,
  SceneOptions,
  SceneViewOptions,
} from '@retikz/vanilla';
import { bindInputCompileOptions, normalizeScene, SceneRuntime } from '@retikz/vanilla';
import { createDomRenderTarget, toRenderWarningDiagnostic } from '@retikz/vanilla/dom';
import type { CSSProperties, FC, ReactNode, Ref } from 'react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { KernelDisplayName } from '../shared';
import {
  mergeThemeDefinitions,
  useDefaultAnimationEnabled,
  useRendererMode,
  useThemeDefinitions,
  useThemeLayers,
} from './context';
import { convertReactToInputSceneWithHandlers } from './convert';
import { buildElementBatch } from './element-batch';
import { EMPTY_HYDRATION_HANDLERS } from './hydration';
import {
  canonicalizeReconcilerOptions,
  deliverDiagnostic,
  rebindRootCompositeInputs,
  toReactDiagnostic,
} from './layout-helpers';
import { LayoutOutput } from './render/LayoutOutput';

/** React 场景声明与提交生命周期的适配属性 */
type LayoutAdapterProps = (
  | {
      /** 完整的持久化场景 */
      ir: IRScene;
      children?: never;
    }
  | {
      ir?: never;
      /** 通过 JSX 声明的图形内容 */
      children: ReactNode;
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
  /** 接收协调器与渲染后端的结构化诊断 */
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
  const ambientThemeLayers = useThemeLayers();

  const {
    ir,
    children,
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

  // 指定 snapshotAt 时与 Vanilla SceneView 对齐：不订阅系统 prefers-reduced-motion 偏好
  const animate = useDefaultAnimationEnabled(snapshotAt !== undefined ? (explicitAnimate ?? true) : explicitAnimate);

  const jsxConversion = useMemo(() => {
    if (ir !== undefined) return undefined;
    return convertReactToInputSceneWithHandlers(children);
  }, [children, ir]);

  const sceneTheme = ir !== undefined ? ir.theme : undefined;
  const themeResolution = useMemo<
    { readonly ok: true; readonly theme: IRTheme | undefined } | { readonly ok: false; readonly error: unknown }
  >(() => {
    try {
      return { ok: true, theme: mergeThemes(...ambientThemeLayers, sceneTheme, theme) };
    } catch (error) {
      return { ok: false, error };
    }
  }, [ambientThemeLayers, sceneTheme, theme]);

  const prepared = useMemo<
    | { readonly ok: true; readonly isInput: false; readonly scene: IRScene }
    | { readonly ok: true; readonly isInput: true; readonly scene: InputScene }
    | { readonly ok: false; readonly error: unknown }
  >(() => {
    if (!themeResolution.ok) return themeResolution;

    const mergedTheme = themeResolution.theme;
    const applyOverrides = <TScene extends InputScene | IRScene>(scene: TScene): TScene => {
      const themed =
        mergedTheme === undefined || isJsonStructurallyEqual(scene.theme, mergedTheme)
          ? scene
          : { ...scene, theme: mergedTheme };
      const viewed = viewBox === undefined ? themed : { ...themed, viewBox };
      if (animations === undefined) return viewed;

      return {
        ...viewed,
        animations: viewed.animations === undefined ? animations : [...viewed.animations, ...animations],
      };
    };

    if (ir !== undefined) return { ok: true, isInput: false, scene: applyOverrides(ir) };
    const input = jsxConversion!.scene;
    return {
      ok: true,
      isInput: true,
      scene: applyOverrides(authoring === undefined ? input : { ...input, authoring }),
    };
  }, [animations, authoring, ir, jsxConversion, themeResolution, viewBox]);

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
  const hostKey = `${renderer}:${resolvedIdPrefix}`;
  const resolvedHandlers = useMemo(() => {
    if (ir !== undefined) return handlers ?? EMPTY_HYDRATION_HANDLERS;
    const collected = jsxConversion!.handlers;
    if (handlers === undefined) return collected;
    if (collected === EMPTY_HYDRATION_HANDLERS) return handlers;
    return mergeRenderHandlers([
      { registration: 0, handlers: collected },
      { registration: 1, handlers },
    ]);
  }, [handlers, ir, jsxConversion]);

  const svgRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onDiagnosticRef = useRef<LayoutProps['onDiagnostic']>(undefined);
  const syncReportDiagnosticRef = useRef<((diagnostic: ReconcilerDiagnostic) => void) | undefined>(undefined);
  const handleRenderWarn = useCallback((warning: RenderWarning) => {
    const diagnostic = toRenderWarningDiagnostic(warning);
    const syncReport = syncReportDiagnosticRef.current;
    if (syncReport !== undefined) {
      syncReport(diagnostic);
      return;
    }
    if (onDiagnosticRef.current !== undefined) deliverDiagnostic(onDiagnosticRef.current, diagnostic);
  }, []);
  const hasDiagnosticListener = onDiagnostic !== undefined;
  const renderConfig = useMemo<InputRenderRuntimeConfig>(
    () => ({
      animation: { enabled: animate, snapshotAt },
      handlerContributions: [{ registration: 0, handlers: resolvedHandlers }],
      ...(width === undefined ? {} : { width }),
      ...(height === undefined ? {} : { height }),
      ...(hasDiagnosticListener ? { onWarn: handleRenderWarn } : {}),
    }),
    [animate, snapshotAt, resolvedHandlers, width, height, hasDiagnosticListener, handleRenderWarn],
  );
  const [frame, setFrame] = useState<{
    result: CompileResult;
    committedHostKey: string;
    animation?: AnimationControls;
  }>();
  const activeSessionRef = useRef<{
    runtime: SceneRuntime;
    reportDiagnostic?: (diagnostic: ReconcilerDiagnostic) => void;
    preparedScene: InputScene | IRScene;
    normalized: Pick<SceneNormalizationResult, 'ir' | 'contributions' | 'runtimeInputs'>;
    options: ProcessOptions;
    host: HTMLCanvasElement | SVGSVGElement;
    config: { current: InputRenderRuntimeConfig };
    failedInput?: {
      ir: IRScene | undefined;
      preparedScene: InputScene | IRScene;
      compile: ProcessOptions['compile'];
    };
    failedThemeError?: unknown;
  }>();

  useEffect(
    () => () => {
      onDiagnosticRef.current = undefined;
      syncReportDiagnosticRef.current = undefined;
      activeSessionRef.current?.runtime.dispose();
      activeSessionRef.current = undefined;
    },
    [],
  );

  useEffect(() => {
    onDiagnosticRef.current = onDiagnostic;
    const previous = activeSessionRef.current;
    let session: SceneRuntime;
    let rendererInput: InputRenderHost;
    if (renderer === 'svg') {
      const host = svgRef.current;
      if (!host) return;
      rendererInput = { backend: 'svg', host, options: { idPrefix: resolvedIdPrefix } };
    } else {
      const host = canvasRef.current;
      if (!host) return;
      rendererInput = { backend: 'canvas', host };
    }
    const { host } = rendererInput;
    if (!prepared.ok) {
      if (previous !== undefined) {
        if (previous.failedThemeError !== prepared.error) {
          previous.failedThemeError = prepared.error;
          if (onDiagnostic) deliverDiagnostic(onDiagnostic, toReactDiagnostic(prepared.error));
        }
        return;
      }
      if (onDiagnostic) deliverDiagnostic(onDiagnostic, toReactDiagnostic(prepared.error));
      return;
    }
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
      let reportDiagnostic: ((diagnostic: ReconcilerDiagnostic) => void) | undefined;
      let normalized: Pick<SceneNormalizationResult, 'ir' | 'contributions' | 'runtimeInputs'>;
      let runtime: SceneRuntime;
      try {
        normalized = prepared.isInput ? normalizeScene(prepared.scene) : { ir: prepared.scene, contributions: [] };
        const runtimeOptions = {
          ...options,
          compile: rebindRootCompositeInputs(ir, normalized.ir, options.compile),
          createTarget: (report: (diagnostic: ReconcilerDiagnostic) => void) => {
            reportDiagnostic = report;
            syncReportDiagnosticRef.current = report;
            target = createDomRenderTarget(rendererInput, () => config.current);
            return target.target;
          },
        };
        runtime = new SceneRuntime(normalized.ir, {
          ...runtimeOptions,
          bindings: prepared.isInput ? normalized : undefined,
        });
      } catch (cause) {
        if (onDiagnostic) deliverDiagnostic(onDiagnostic, toReactDiagnostic(cause));
        throw cause;
      } finally {
        syncReportDiagnosticRef.current = undefined;
      }
      previous?.runtime.dispose();
      activeSessionRef.current = {
        runtime,
        reportDiagnostic,
        preparedScene: prepared.scene,
        normalized,
        options,
        host,
        config,
      };
      const publish = () =>
        setFrame({
          result: runtime.current.compilation.result,
          committedHostKey: hostKey,
          animation: target.read().animation,
        });
      session = runtime;
      runtime.subscribe(publish);
      publish();
    } else {
      // 扩展数组按定义引用比较；Composite 输入是与 Source 配对的不透明句柄，按身份比较
      session = previous.runtime;
      const sameInput =
        previous.preparedScene === prepared.scene &&
        previous.options.compile?.compositeInputs === options.compile?.compositeInputs &&
        isObjectPropertiesEqual(previous.options.compile, options.compile, { depth: 2 });
      if (sameInput && previous.config.current === renderConfig) {
        previous.failedInput = undefined;
        previous.failedThemeError = undefined;
        return;
      }
      const sameFailedInput =
        !sameInput &&
        previous.failedInput !== undefined &&
        previous.failedInput.ir === ir &&
        isObjectPropertiesEqual(previous.failedInput.preparedScene, prepared.scene, { depth: 6 }) &&
        previous.failedInput.compile?.compositeInputs === options.compile?.compositeInputs &&
        isObjectPropertiesEqual(previous.failedInput.compile, options.compile, { depth: 2 });
      syncReportDiagnosticRef.current = previous.reportDiagnostic;
      try {
        if (sameFailedInput) {
          if (previous.config.current !== renderConfig) {
            const priorConfig = previous.config.current;
            previous.config.current = renderConfig;
            try {
              previous.runtime.updateTarget();
            } catch {
              previous.config.current = priorConfig;
            }
          }
        } else {
          const priorConfig = previous.config.current;
          const priorCommitted = previous.runtime.current;
          previous.config.current = renderConfig;
          let enteredRuntime = false;
          let normalized: Pick<SceneNormalizationResult, 'ir' | 'contributions' | 'runtimeInputs'> =
            previous.normalized;
          try {
            normalized =
              previous.preparedScene === prepared.scene
                ? previous.normalized
                : prepared.isInput
                  ? normalizeScene(prepared.scene)
                  : { ir: prepared.scene, contributions: [] };
            if (sameInput) {
              enteredRuntime = true;
              previous.runtime.updateTarget();
            } else {
              const boundCompile = rebindRootCompositeInputs(ir, normalized.ir, options.compile);
              const batch =
                options.reconciler?.mode === 'incremental' &&
                !options.compile?.compositeInputs &&
                !previous.options.compile?.compositeInputs &&
                isObjectPropertiesEqual(previous.options.compile, options.compile, { depth: 2 }) &&
                isObjectPropertiesEqual(previous.normalized.contributions, normalized.contributions, { depth: 5 })
                  ? buildElementBatch(
                      previous.runtime,
                      previous.normalized.ir,
                      normalized.ir,
                      previous.normalized.runtimeInputs,
                      normalized.runtimeInputs,
                    )
                  : undefined;
              if (batch === undefined) {
                const boundOptions = bindInputCompileOptions(
                  normalized.ir,
                  prepared.isInput ? normalized : undefined,
                  boundCompile,
                );
                enteredRuntime = true;
                previous.runtime.replace(normalized.ir, boundOptions);
              } else if (batch.patched.length) {
                enteredRuntime = true;
                previous.runtime.update(batch);
              } else if (priorConfig !== renderConfig) {
                enteredRuntime = true;
                previous.runtime.updateTarget();
              }
            }
            activeSessionRef.current = {
              ...previous,
              normalized,
              preparedScene: prepared.scene,
              options,
              failedInput: undefined,
              failedThemeError: undefined,
            };
          } catch (cause) {
            if (previous.runtime.current !== priorCommitted) {
              activeSessionRef.current = {
                ...previous,
                normalized,
                preparedScene: prepared.scene,
                options,
                failedInput: undefined,
                failedThemeError: undefined,
              };
            } else {
              previous.config.current = priorConfig;
              if (!sameInput) previous.failedInput = { ir, preparedScene: prepared.scene, compile: options.compile };
              if (!enteredRuntime && onDiagnostic) deliverDiagnostic(onDiagnostic, toReactDiagnostic(cause));
            }
            // Vanilla 保留最后一次成功结果，提交失败不发布新帧
          }
        }
      } finally {
        syncReportDiagnosticRef.current = undefined;
      }
    }

    const diagnostics = session.diagnostics();
    if (!onDiagnostic) return;
    for (const diagnostic of diagnostics) deliverDiagnostic(onDiagnostic, diagnostic);
  }, [hostKey, ir, prepared, options, onDiagnostic, renderConfig, renderer, resolvedIdPrefix]);

  if (!prepared.ok && frame === undefined) throw prepared.error;

  const isCurrentHostCommitted = frame?.committedHostKey === hostKey;

  return (
    <LayoutOutput
      key={hostKey}
      result={isCurrentHostCommitted ? frame.result : undefined}
      layoutFallback={prepared.ok ? prepared.scene.viewBox : undefined}
      backend={renderer}
      canvasRef={canvasRef}
      svgRef={svgRef}
      animation={isCurrentHostCommitted ? frame.animation : undefined}
      width={width}
      height={height}
      className={className}
      style={style}
      animationRef={animationRef}
      onArtifacts={isCurrentHostCommitted && reconciler?.shouldCaptureArtifacts === true ? onArtifacts : undefined}
      onCompileResult={isCurrentHostCommitted ? onCompileResult : undefined}
    />
  );
};
Layout.displayName = KernelDisplayName.Layout;
