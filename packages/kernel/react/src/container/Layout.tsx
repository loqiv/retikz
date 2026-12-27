import { createCompositeInputBindings, resolveCompositeInputScope, safeThrownDetail } from '@retikz/core';
import type { IRScene, CompositeArtifact } from '@retikz/core';
import { isObjectPropertiesEqual, RetikzError } from '@retikz/foundation';
import { ReconcilerMode, ReconcilerUpdateStrategy } from '@retikz/reconciler';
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
  LayerReconcilerOptions,
  SceneNormalizationResult,
  ProcessOptions,
  SceneOptions,
  SceneViewOptions,
} from '@retikz/vanilla';
import { bindInputCompileOptions, normalizeScene, SceneRuntime, compileToScene } from '@retikz/vanilla';
import { createDomRenderTarget, toRenderWarningDiagnostic } from '@retikz/vanilla/dom';
import type { CSSProperties, FC, ReactNode, Ref } from 'react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import type { ScopeStyleProps } from '../components';
import { Scope } from '../components';
import { RetikzReactErrorCode } from '../error';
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

const deliverDiagnostic = (report: NonNullable<LayoutProps['onDiagnostic']>, diagnostic: ReconcilerDiagnostic) => {
  try {
    report(diagnostic);
  } catch (cause) {
    if (__DEV__) console.warn('[retikz] <Layout> onDiagnostic callback failed', cause);
  }
};

const toReactDiagnostic = (cause: unknown): ReconcilerDiagnostic => {
  let code: string = RetikzReactErrorCode.Kernel;
  try {
    if (cause instanceof RetikzError) code = cause.code;
  } catch {
    // 异常对象可能拒绝读取原型或错误码
  }
  return {
    code,
    phase: 'normalize',
    owner: 'kernel/react',
    severity: 'error',
    message: safeThrownDetail(cause),
    cause,
  };
};

/** 根覆盖不改变子路径，先校验作者输入来源，再将相同路径绑定到本帧 IR */
const rebindRootCompositeInputs = (
  source: IRScene | undefined,
  target: IRScene,
  compile: ProcessOptions['compile'],
): ProcessOptions['compile'] => {
  if (!source || source === target || !compile?.compositeInputs) return compile;
  const { bindings } = resolveCompositeInputScope(source, compile.compositeInputs);
  return { ...compile, compositeInputs: createCompositeInputBindings(target, bindings) };
};

/** 规范化协调器缺省开关与模式专属字段，避免语义等价的配置切换意外重建会话 */
const canonicalizeReconcilerOptions = (reconciler: LayerReconcilerOptions | undefined) => {
  const mode = reconciler?.mode ?? ReconcilerMode.Full;
  return {
    mode,
    shouldCaptureArtifacts: reconciler?.shouldCaptureArtifacts === true,
    shouldCaptureProvenance: reconciler?.shouldCaptureProvenance === true,
    updateStrategy:
      mode === ReconcilerMode.Incremental ? (reconciler?.updateStrategy ?? ReconcilerUpdateStrategy.Auto) : undefined,
    trace: reconciler?.trace,
  };
};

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

  // 指定 snapshotAt 时与 Vanilla SceneView 对齐：不订阅系统 prefers-reduced-motion 偏好
  const animate = useDefaultAnimationEnabled(snapshotAt !== undefined ? (explicitAnimate ?? true) : explicitAnimate);

  const jsxConversion = useMemo(() => {
    if (ir !== undefined) return undefined;
    return convertReactToInputSceneWithHandlers(
      rootScope?.defaults === undefined ? children : <Scope defaults={rootScope.defaults}>{children}</Scope>,
    );
  }, [children, ir, rootScope]);

  const prepared = useMemo<
    { readonly isInput: false; readonly scene: IRScene } | { readonly isInput: true; readonly scene: InputScene }
  >(() => {
    const applyOverrides = <TScene extends InputScene | IRScene>(scene: TScene): TScene => {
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
    };

    if (ir !== undefined) return { isInput: false, scene: applyOverrides(ir) };
    const input = jsxConversion!.scene;
    return { isInput: true, scene: applyOverrides(authoring === undefined ? input : { ...input, authoring }) };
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
    committedHostKey: string | null;
    animation?: AnimationControls;
  }>(() => {
    const previewCompile = prepared.isInput
      ? options.compile
      : rebindRootCompositeInputs(ir, prepared.scene, options.compile);
    // 首帧预览仅用于同步计算宿主尺寸，避免在 render/SSR 期间提前派发用户 onWarn 或开发环境重复告警
    return {
      result: compileToScene(prepared.scene, {
        compile: { ...previewCompile, onWarn: () => {} },
      }),
      committedHostKey: null,
    };
  });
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
      const normalized = prepared.isInput ? normalizeScene(prepared.scene) : { ir: prepared.scene, contributions: [] };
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
      let runtime: SceneRuntime;
      try {
        runtime = new SceneRuntime(normalized.ir, {
          ...runtimeOptions,
          bindings: prepared.isInput ? normalized : undefined,
        });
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
          previous.config.current = renderConfig;
          let enteredRuntime = false;
          try {
            const normalized =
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
            };
          } catch (cause) {
            previous.config.current = priorConfig;
            if (!sameInput) previous.failedInput = { ir, preparedScene: prepared.scene, compile: options.compile };
            if (!enteredRuntime && onDiagnostic) deliverDiagnostic(onDiagnostic, toReactDiagnostic(cause));
            // Vanilla 保留最后一次成功结果，失败不发布新帧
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

  const isCurrentHostCommitted = frame.committedHostKey === hostKey;

  return (
    <LayoutOutput
      key={hostKey}
      result={frame.result}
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
