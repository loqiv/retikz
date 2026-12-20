import {
  createCompositeInputBindings,
  fallbackMeasurer,
  safeThrownDetail,
  resolveCompositeInputScope,
  resolveCoreProviderDependencies,
} from '@retikz/core';
import type { IRScene, TextMeasurer } from '@retikz/core';
import { RetikzError } from '@retikz/foundation';
import type {
  CompileOptions,
  CompileResult,
  FullSceneReconcilerOptions,
  IncrementalSceneReconcilerOptions,
  ReconcilerCommitTarget,
  ReconcilerDiagnostic,
  ReconcilerResult,
  WeaveBatch,
} from '@retikz/reconciler';
import { SceneReconciler } from '@retikz/reconciler';

import { RetikzVanillaError, RetikzVanillaErrorCode } from '../error';
import type { InputScene, SceneNormalizationResult } from '../normalize';
import { isInputScene, normalizeScene } from '../normalize';
import { RuntimeSubscriptions } from './subscriptions';
import { renderToSvg } from './svg';
import type { RenderToSvgOptions } from './svg';

/** 部分浏览器只提供字宽，不提供实际字形上下边界 */
type BrowserTextMetrics = Pick<TextMetrics, 'width'> &
  Partial<Pick<TextMetrics, 'actualBoundingBoxAscent' | 'actualBoundingBoxDescent'>>;

/** 为本次会话或批量编译提供惰性文字测量器；无法获取 Canvas 上下文时使用估算值 */
export const createDefaultTextMeasurer = (): TextMeasurer => {
  let context: CanvasRenderingContext2D | null | undefined;
  let bodyFontFamily: string | undefined;
  let hasResolvedBodyFont = false;
  return (text, font) => {
    if (context === undefined) {
      try {
        context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
      } catch {
        context = null;
      }
    }
    if (context === null) return fallbackMeasurer(text, font);

    let family = font.family;
    if (family === undefined) {
      if (!hasResolvedBodyFont) {
        hasResolvedBodyFont = true;
        const body = document.querySelector('body');
        bodyFontFamily =
          typeof getComputedStyle === 'undefined' || body === null
            ? undefined
            : getComputedStyle(body).fontFamily.trim() || undefined;
      }
      family = bodyFontFamily ?? 'sans-serif';
    }
    context.font = `${font.style ?? 'normal'} ${font.weight ?? 'normal'} ${font.size}px ${family}`;
    const metrics: BrowserTextMetrics = context.measureText(text);
    const ascent = Math.max(0, metrics.actualBoundingBoxAscent ?? font.size * 0.8);
    const descent = Math.max(0, metrics.actualBoundingBoxDescent ?? font.size * 0.2);
    return { width: metrics.width, height: ascent + descent || font.size * 1.2, ascent, descent };
  };
};

/** 协调器执行选项；提交目标由宿主接入 */
export type LayerReconcilerOptions =
  | Omit<FullSceneReconcilerOptions, 'target'>
  | Omit<IncrementalSceneReconcilerOptions, 'target'>;

/** 单图的编译与协调器配置 */
export type ProcessOptions = Readonly<{
  /** 编译选项 */
  compile?: CompileOptions;
  /** 协调器执行选项；提交目标由宿主接入 */
  reconciler?: LayerReconcilerOptions;
}>;

/** 单场景的处理配置与可选宿主接线 */
type SceneRuntimeOptions = ProcessOptions & {
  /** 在首次提交时创建渲染目标，后续提交复用该目标 */
  readonly createTarget?: () => ReconcilerCommitTarget;
};

/** 只属于当前 IR 的嵌入定义来源及实例数据 */
export type SceneInputBindings = Pick<SceneNormalizationResult, 'contributions' | 'runtimeInputs'>;

/** 将作者贡献和实例输入绑定到本次归一化的 IR，不改变会话默认配置 */
export const bindInputCompileOptions = (
  ir: IRScene,
  bindings: SceneInputBindings | undefined,
  compileOptions: CompileOptions = {},
): CompileOptions => {
  // ⚡纯 Kernel 场景无嵌入贡献与运行时输入时直接复用原编译选项，跳过依赖合并与对象克隆
  if (!bindings || (bindings.contributions.length === 0 && bindings.runtimeInputs === undefined)) return compileOptions;
  const definitions =
    bindings.contributions.length === 0
      ? undefined
      : resolveCoreProviderDependencies({
          contributions: bindings.contributions,
          definitions: compileOptions,
        });
  const options = definitions === undefined ? { ...compileOptions } : { ...compileOptions, ...definitions };
  if (bindings.runtimeInputs !== undefined) {
    const explicit = compileOptions.compositeInputs;
    const inputs =
      explicit === undefined
        ? bindings.runtimeInputs
        : [...resolveCompositeInputScope(ir, explicit).bindings, ...bindings.runtimeInputs];
    options.compositeInputs = createCompositeInputBindings(ir, inputs);
  }
  return options;
};

const toRuntimeDiagnostic = (phase: 'normalize' | 'publish' | 'subscribe', cause: unknown): ReconcilerDiagnostic => {
  let code = 'VANILLA_RUNTIME_FAILED';
  try {
    if (cause instanceof RetikzError) code = cause.code;
  } catch {
    // 异常对象可能拒绝读取原型或错误码。
  }
  return { code, phase, severity: 'error', message: safeThrownDetail(cause), owner: 'kernel/vanilla', cause };
};

const activeUpdates = new WeakSet<SceneRuntime>();

/** 层栈须在释放任一会话前检查所有借出的会话。 */
export const assertRuntimeCanDispose = (runtime: SceneRuntime): void => {
  if (activeUpdates.has(runtime))
    throw new RetikzVanillaError(RetikzVanillaErrorCode.Processing, 'Cannot dispose an active update');
};

/** 单场景会话：将输入交给协调器，并在渲染目标提交成功后发布结果 */
export class SceneRuntime {
  private readonly baseCompile: CompileOptions;
  private readonly listeners = new RuntimeSubscriptions<ReconcilerResult>(cause =>
    this.failures.push(toRuntimeDiagnostic('subscribe', cause)),
  );
  private readonly failures: Array<ReconcilerDiagnostic> = [];
  private readonly reconciler: SceneReconciler;
  /** 同一会话内复用离屏测量 Canvas 上下文，每次 replace 只按需刷新默认字体 */
  private defaultMeasureContext: CanvasRenderingContext2D | null | undefined;
  /** 构造时随首次成功 mount 发布，之后只在底层提交成功后替换 */
  private committedResult!: ReconcilerResult;
  private disposed = false;

  /** 最后一次成功提交的结果 */
  get current(): ReconcilerResult {
    return this.committedResult;
  }

  /** 从已类型化的 Core IR 建立会话并提交首帧 */
  constructor(ir: IRScene, options: SceneRuntimeOptions & { bindings?: SceneInputBindings } = {}) {
    this.baseCompile = options.compile ?? {};
    this.reconciler = new SceneReconciler(undefined, {
      ...options.reconciler,
      target: options.createTarget === undefined ? undefined : this.createCommitTarget(options.createTarget),
    });
    try {
      this.compileIR(ir, bindInputCompileOptions(ir, options.bindings, this.baseCompile));
    } catch (cause) {
      this.reconciler.dispose();
      throw cause;
    }
  }

  /** 从单图作者声明及其嵌入贡献建立会话 */
  static fromInput(input: InputScene, options: SceneRuntimeOptions = {}) {
    const normalized = normalizeScene(input);
    return new SceneRuntime(normalized.ir, { ...options, bindings: normalized });
  }

  /** 导出最后一次成功提交的场景，不重新编译或发送通知 */
  toSvgString(options?: RenderToSvgOptions) {
    return renderToSvg(this.current.compilation.result.scene, options);
  }

  /** 订阅后续成功提交 */
  subscribe(listener: (result: ReconcilerResult) => void) {
    this.assertActive();
    return this.listeners.subscribe(listener);
  }

  /** 完整替换 IR 或作者输入；显式配置和作者绑定仅对本次编译生效 */
  replace(source: IRScene | InputScene, compile: CompileOptions = this.baseCompile) {
    if (!isInputScene(source)) {
      this.compileIR(source, compile);
      return;
    }

    this.assertActive();
    let normalized: SceneNormalizationResult;
    try {
      normalized = normalizeScene(source);
      compile = bindInputCompileOptions(normalized.ir, normalized, compile);
    } catch (cause) {
      this.failures.push(toRuntimeDiagnostic('normalize', cause));
      throw cause;
    }
    this.compileIR(normalized.ir, compile);
  }

  /** 使用已编译结果刷新提交目标并发布新版本，不重新编译场景 */
  updateTarget() {
    this.publish(() => this.reconciler.updateTarget());
  }

  /** 读取指定版本的 scope 地址 */
  getScopeId(path: ReadonlyArray<number>, expected: ReconcilerResult) {
    this.assertActive();
    return this.reconciler.getScopeId(path, expected);
  }

  /** 将变更批次应用到指定的已提交版本 */
  update(batch: WeaveBatch, expected?: ReconcilerResult) {
    this.publish(() => this.reconciler.update(batch, expected));
  }

  /** 读取并清空本会话的诊断 */
  diagnostics(): ReadonlyArray<ReconcilerDiagnostic> {
    const diagnostics = this.reconciler.diagnostics();
    if (this.failures.length === 0) return diagnostics;
    const failures = this.failures.splice(0);
    for (const diagnostic of diagnostics) failures.push(diagnostic);
    return failures;
  }

  /** 释放会话并禁止后续写入 */
  dispose() {
    this.reconciler.dispose();
    this.disposed = true;
    this.listeners.clear();
  }

  /** 将本次输入交给同一个协调器：首帧挂载，后续完整替换 */
  private compileIR(ir: IRScene, compileOptions: CompileOptions) {
    const options =
      compileOptions.measureText === undefined
        ? {
            ...compileOptions,
            measureText: this.createSessionTextMeasurer(),
          }
        : compileOptions;
    this.publish(() => this.reconciler.replace(ir, options));
  }

  /** 在会话生命周期内复用离屏测量 Canvas，仅在每次编译缺省 font.family 时读取一次页面字体 */
  private createSessionTextMeasurer(): TextMeasurer {
    let bodyFontFamily: string | undefined;
    let hasResolvedBodyFont = false;
    return (text, font) => {
      if (this.defaultMeasureContext === undefined) {
        try {
          this.defaultMeasureContext =
            typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
        } catch {
          this.defaultMeasureContext = null;
        }
      }
      const context = this.defaultMeasureContext;
      if (context === null) return fallbackMeasurer(text, font);

      let family = font.family;
      if (family === undefined) {
        if (!hasResolvedBodyFont) {
          hasResolvedBodyFont = true;
          const body = document.querySelector('body');
          bodyFontFamily =
            typeof getComputedStyle === 'undefined' || body === null
              ? undefined
              : getComputedStyle(body).fontFamily.trim() || undefined;
        }
        family = bodyFontFamily ?? 'sans-serif';
      }
      context.font = `${font.style ?? 'normal'} ${font.weight ?? 'normal'} ${font.size}px ${family}`;
      const metrics: BrowserTextMetrics = context.measureText(text);
      const ascent = Math.max(0, metrics.actualBoundingBoxAscent ?? font.size * 0.8);
      const descent = Math.max(0, metrics.actualBoundingBoxDescent ?? font.size * 0.2);
      return { width: metrics.width, height: ascent + descent || font.size * 1.2, ascent, descent };
    };
  }

  /** 首次提交时接入宿主目标；实际提交与回滚由目标执行 */
  private createCommitTarget(createTarget: () => ReconcilerCommitTarget): ReconcilerCommitTarget {
    let target: ReconcilerCommitTarget | undefined;
    return {
      prepare: message => {
        this.assertActive();
        target ??= createTarget();
        this.assertActive();
        const token = target.prepare(message);
        return {
          commit: () => {
            this.assertActive();
            token.commit();
            this.assertActive();
          },
          rollback: () => token.rollback(),
          dispose: () => token.dispose(),
        };
      },
      dispose: () => target?.dispose?.(),
    };
  }

  /** 只发布协调器实际提交的新结果 */
  private publish(commit: () => ReconcilerResult) {
    this.assertActive();
    const outermost = !activeUpdates.has(this);
    if (outermost) activeUpdates.add(this);
    let committed: ReconcilerResult;
    try {
      committed = commit();
    } catch (cause) {
      this.failures.push(toRuntimeDiagnostic('publish', cause));
      throw cause;
    } finally {
      if (outermost) activeUpdates.delete(this);
    }
    if (committed === this.committedResult) return;
    this.committedResult = committed;
    this.listeners.publish(committed);
  }

  private assertActive() {
    if (this.disposed)
      throw new RetikzVanillaError(RetikzVanillaErrorCode.Processing, 'Processing controller is disposed');
  }
}

/** 同步编译作者输入或 IR，返回 Scene（传入 `reconciler.shouldCaptureArtifacts: true` 时附带 `artifacts`） */
export const compileToScene = (source: InputScene | IRScene, options: ProcessOptions = {}): CompileResult => {
  const runtime = isInputScene(source) ? SceneRuntime.fromInput(source, options) : new SceneRuntime(source, options);
  try {
    return runtime.current.compilation.result;
  } finally {
    runtime.dispose();
  }
};
