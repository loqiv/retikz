import type { Scene } from '@retikz/core';
import type { PerformanceTraceSink } from '@retikz/foundation';
import type { ReconcilerCommitTarget } from '@retikz/reconciler';

import type { AnimationControls } from '../_animation';
import { RenderTracePhase, RenderTraceUnit } from '../_shared';
import { isRetikzRenderError, RetikzRenderError, RetikzRenderErrorCode } from '../error';
import { isRuntimeStructurallyEqual, prepareRuntimeConfig } from './_shared';
import type { InputRenderRuntimeConfig } from './_shared';
import { createBuiltinCanvasRenderer } from './canvas';
import { isHostElement, RendererExecutor, RenderMode } from './renderer';
import type {
  InputCanvasRendererFactory,
  InputRendererFactory,
  InputSvgRendererFactory,
  RendererFactory,
  RendererRead,
} from './renderer';
import { createBuiltinSvgRenderer } from './svg';

/** `createRenderTarget` 的配置项，用于将协调器提交接入保留式 DOM 宿主 */
export type RenderTargetOptions = Readonly<{
  /** 宿主提交阶段的可选性能追踪回调 */
  trace?: PerformanceTraceSink;
  /** 创建宿主渲染器实例的工厂函数 */
  rendererFactory: RendererFactory;
  /** 每次准备提交时读取当前运行时配置的回调 */
  configuration: () => InputRenderRuntimeConfig;
}> &
  (
    | (InputSvgRendererFactory &
        Readonly<{
          /** 接管 SVG 宿主时用于校验首帧一致性的预期场景 */
          expectedInitialScene?: Scene;
        }>)
    | InputCanvasRendererFactory
  );

/** 运行时对外的单宿主提交目标与状态读取句柄 */
export type RenderTarget = Readonly<{
  /** 供协调会话驱动的单目标事务提交协议 */
  target: ReconcilerCommitTarget;
  /**
   * 读取最近一次成功提交的宿主快照与动画控制器
   * @throws `RetikzRenderError`（`RuntimeScenePatchSnapshotMismatch`）目标尚未提交或已释放时抛出
   */
  read: () => RendererRead;
}>;

const invalidRendererRead = (cause: unknown): never => {
  throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererInvalid, cause });
};

const findPropertyDescriptor = (value: object, key: PropertyKey): PropertyDescriptor | undefined => {
  let current: object | null = value;

  while (current !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(current, key);
    if (descriptor !== undefined) return descriptor;
    current = Object.getPrototypeOf(current);
  }

  return undefined;
};

const captureAnimationState = <TValue extends number | boolean>(
  controls: object,
  key: 'time' | 'isRunning',
  validate: (value: unknown) => value is TValue,
): (() => TValue) => {
  const descriptor = findPropertyDescriptor(controls, key);
  if (descriptor === undefined) return invalidRendererRead({ controls, key });

  const read =
    descriptor.get === undefined ? () => descriptor.value as unknown : () => descriptor.get?.call(controls) as unknown;
  const initial = read();
  if (!validate(initial)) return invalidRendererRead({ controls, key, value: initial });

  return () => {
    try {
      const value = read();
      return validate(value) ? value : invalidRendererRead({ controls, key, value });
    } catch (cause) {
      if (isRetikzRenderError(cause)) throw cause;
      return invalidRendererRead(cause);
    }
  };
};

const freezeAnimationControls = (
  controls: AnimationControls,
  cache: WeakMap<object, AnimationControls>,
): AnimationControls => {
  const candidate: unknown = controls;
  if (typeof candidate !== 'object' || candidate === null) return invalidRendererRead(controls);

  const cached = cache.get(candidate);
  if (cached !== undefined) return cached;

  const play = Reflect.get(candidate, 'play');
  const pause = Reflect.get(candidate, 'pause');
  const seek = Reflect.get(candidate, 'seek');
  const dispose = Reflect.get(candidate, 'dispose');
  if (
    typeof play !== 'function' ||
    typeof pause !== 'function' ||
    typeof seek !== 'function' ||
    typeof dispose !== 'function'
  ) {
    return invalidRendererRead(controls);
  }

  const readTime = captureAnimationState<number>(
    candidate,
    'time',
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
  const readRunning = captureAnimationState<boolean>(
    candidate,
    'isRunning',
    (value): value is boolean => typeof value === 'boolean',
  );

  const wrapper: AnimationControls = {
    play: () => {
      Reflect.apply(play, candidate, []);
    },
    pause: () => {
      Reflect.apply(pause, candidate, []);
    },
    seek: (timeMs: number) => {
      Reflect.apply(seek, candidate, [timeMs]);
    },
    dispose: () => {
      Reflect.apply(dispose, candidate, []);
    },
    get time() {
      return readTime();
    },
    get isRunning() {
      return readRunning();
    },
  };

  const frozen = Object.freeze(wrapper);
  cache.set(candidate, frozen);

  return frozen;
};

const snapshotRendererRead = (read: RendererRead, cache: WeakMap<object, AnimationControls>): RendererRead => {
  try {
    return Object.freeze({
      snapshot: read.snapshot,
      ...(read.animation === undefined ? {} : { animation: freezeAnimationControls(read.animation, cache) }),
    });
  } catch (cause) {
    if (isRetikzRenderError(cause)) throw cause;
    throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererInvalid, cause });
  }
};

/** 管理单宿主提交目标的已提交读取快照、事务回滚与释放重入守卫 */
class RenderTargetController {
  readonly target: ReconcilerCommitTarget;

  private readonly animationControlsCache = new WeakMap<object, AnimationControls>();
  private committedRead: RendererRead | undefined;
  private disposed = false;
  private disposeInProgress = false;

  constructor(
    private readonly options: RenderTargetOptions,
    private readonly executor: RendererExecutor,
  ) {
    this.target = {
      prepare: message => this.prepare(message),
      dispose: () => this.dispose(),
    };
  }

  /** 读取最近已提交的宿主状态；未提交或已释放时抛出错误 */
  read(): RendererRead {
    if (this.disposed || this.committedRead === undefined) {
      throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeScenePatchSnapshotMismatch });
    }
    return this.committedRead;
  }

  private prepare(
    message: Parameters<ReconcilerCommitTarget['prepare']>[0],
  ): ReturnType<ReconcilerCommitTarget['prepare']> {
    try {
      const mounted = this.committedRead !== undefined;
      const priorRead = this.committedRead;
      if (this.disposed) {
        throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeScenePatchRevisionMismatch });
      }
      if (
        !mounted &&
        this.options.backend === RenderMode.Svg &&
        this.options.expectedInitialScene !== undefined &&
        (message.kind !== 'snapshot' || !isRuntimeStructurallyEqual(this.options.expectedInitialScene, message.scene))
      ) {
        throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererInitialFrameMismatch });
      }
      const sameCompilation = message.kind === 'patch' && message.patches.length === 0 && message.root === undefined;
      const token = this.executor.prepare(message, prepareRuntimeConfig(this.options.configuration()));
      let committed = false;
      return {
        commit: () => {
          token.commit();
          this.committedRead = snapshotRendererRead(this.executor.read(), this.animationControlsCache);
          committed = true;
        },
        rollback: () => {
          committed = false;
          try {
            token.rollback();
          } finally {
            this.committedRead = priorRead;
          }
        },
        dispose: () => {
          try {
            token.dispose();
          } finally {
            if (committed) {
              try {
                this.options.trace?.({
                  owner: `kernel/render/${this.options.backend}`,
                  phase: mounted ? RenderTracePhase.Update : RenderTracePhase.Commit,
                  unit: RenderTraceUnit.SceneChange,
                  outcome: message.kind === 'patch' ? 'incremental' : 'full',
                  visited: sameCompilation ? 0 : 1,
                  reused: 0,
                  changed: sameCompilation ? 0 : 1,
                });
              } catch {
                /* 观测失败不撤销宿主提交 */
              }
            }
          }
        },
      };
    } catch (cause) {
      if (isRetikzRenderError(cause)) throw cause;
      throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererPrepareFailed, cause });
    }
  }

  private dispose(): void {
    if (this.disposeInProgress) return;
    this.disposed = true;
    this.committedRead = undefined;
    this.disposeInProgress = true;
    try {
      this.executor.dispose();
    } finally {
      this.disposeInProgress = false;
    }
  }
}

/**
 * 根据输入后端类型创建内置 SVG 或 Canvas 渲染器句柄
 * @param input 包含后端类型、宿主 DOM 元素与初始化选项的工厂输入
 * @returns 与输入后端对应的内置渲染器句柄
 */
export const createBuiltinRenderer = ((input: InputRendererFactory) =>
  input.backend === RenderMode.Svg
    ? createBuiltinSvgRenderer(input.host, input.options)
    : createBuiltinCanvasRenderer(input.host, input.options)) as RendererFactory;

/**
 * 创建绑定到单个 SVG 或 Canvas 宿主的事务式提交目标
 * @description 负责校验宿主与渲染器归属、回滚失败提交并冻结对外读取的动画控制器
 * @param input 宿主元素、渲染器工厂与运行时配置读取器等参数
 * @returns 包含事务提交协议与已提交状态读取方法的目标对象
 * @throws `RetikzRenderError`（`RuntimeParticipantInputInvalid` / `RuntimeRendererInvalid`）输入宿主非法或工厂返回的渲染器与宿主不匹配时抛出
 */
export const createRenderTarget = (input: RenderTargetOptions): RenderTarget => {
  let targetOptions: RenderTargetOptions;
  try {
    targetOptions = { ...input, backend: input.backend, host: input.host } as RenderTargetOptions;
  } catch (cause) {
    throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeParticipantInputInvalid, cause });
  }
  if (!isHostElement(targetOptions.host, targetOptions.backend))
    throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeParticipantInputInvalid, cause: targetOptions });
  const renderer =
    targetOptions.backend === RenderMode.Svg
      ? targetOptions.rendererFactory({
          backend: RenderMode.Svg,
          host: targetOptions.host,
          options: targetOptions.options,
        })
      : targetOptions.rendererFactory({
          backend: RenderMode.Canvas,
          host: targetOptions.host,
          options: targetOptions.options,
        });
  const executor = RendererExecutor.from(renderer);
  if (executor === undefined || renderer.backend !== targetOptions.backend || renderer.host !== targetOptions.host) {
    let disposeFailure: unknown;
    if (executor !== undefined) {
      try {
        executor.dispose();
      } catch (cause) {
        disposeFailure = cause;
      }
    }
    throw new RetikzRenderError({
      code: RetikzRenderErrorCode.RuntimeRendererInvalid,
      cause: { renderer, disposeFailure },
    });
  }
  const controller = new RenderTargetController(targetOptions, executor);

  return {
    target: controller.target,
    read: () => controller.read(),
  };
};
