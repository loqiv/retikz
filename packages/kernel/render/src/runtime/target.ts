import type { Scene } from '@retikz/core';
import type { PerformanceTraceSink } from '@retikz/foundation';
import type { ReconcilerCommitTarget } from '@retikz/reconciler';

import type { AnimationControls } from '../_animation';
import { RenderTracePhase, RenderTraceUnit } from '../_shared';
import { isRetikzRenderError, RetikzRenderError, RetikzRenderErrorCode } from '../error';
import { createBuiltinCanvasRenderer } from './canvas';
import { prepareRuntimeConfig } from './config';
import type { InputRenderRuntimeConfig } from './config';
import { getRendererExecutor, isRenderer, isSvgHost, isCanvasHost } from './renderer';
import type { Renderer, RendererFactory, RendererRead, InputRendererFactory } from './renderer';
import { isRuntimeStructurallyEqual } from './shared';
import { createBuiltinSvgRenderer } from './svg';

const leaseOwners = new WeakMap<RenderLease, object>();

/** 同一宿主重建编译会话时用于交接渲染器所有权的租约句柄 */
export type RenderLease = Readonly<{
  /** 被交接的渲染器句柄 */
  renderer: Renderer;
}>;

/** `createRenderTarget` 的配置项，用于将协调器提交接入保留式 DOM 宿主 */
export type RenderTargetOptions = Readonly<{
  /** 宿主提交阶段的可选性能追踪回调 */
  trace?: PerformanceTraceSink;
  /** 创建宿主渲染器实例的工厂函数 */
  rendererFactory: RendererFactory;
  /** 重建编译会话时要接管的既有渲染器租约；传入后复用原渲染器与修订基线 */
  rendererLease?: RenderLease;
  /** 每次准备提交时读取当前运行时配置的回调 */
  configuration: () => InputRenderRuntimeConfig;
  /**
   * 首次挂载宿主时的接入模式；`'create'` 重建宿主内容，`'adopt'` 接管已有服务端渲染 DOM
   * @default 'create'
   */
  mountMode?: 'create' | 'adopt';
}> &
  (
    | (Extract<InputRendererFactory, { backend: 'svg' }> &
        Readonly<{
          /** 接管 SVG 宿主时用于校验首帧一致性的预期场景 */
          expectedInitialScene?: Scene;
        }>)
    | Extract<InputRendererFactory, { backend: 'canvas' }>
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
  /** 供后续会话在同一宿主上接管渲染器所有权的稳定租约句柄 */
  lease: RenderLease;
}>;

/** 验证渲染器句柄与当前目标声明的后端及宿主元素一致 */
const isRetikzRendererForHost = (renderer: Renderer, options: RenderTargetOptions): boolean =>
  isRenderer(renderer) && renderer.backend === options.backend && renderer.host === options.host;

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

/** 管理单宿主提交目标的租约交接、修订偏移、已提交读取快照与释放重入守卫 */
class RenderTargetController {
  readonly target: ReconcilerCommitTarget;
  readonly lease: RenderLease;

  private readonly owner = {};
  private readonly animationControlsCache = new WeakMap<object, AnimationControls>();
  private readonly leaseRevision: number | undefined;
  private readonly offset: number;
  private committedRead: RendererRead | undefined;
  private disposed = false;
  private disposeInProgress = false;

  constructor(
    private readonly options: RenderTargetOptions,
    private readonly executor: NonNullable<ReturnType<typeof getRendererExecutor>>,
    lease: RenderLease,
  ) {
    this.lease = lease;
    if (options.rendererLease === undefined) leaseOwners.set(lease, this.owner);
    this.leaseRevision = options.rendererLease === undefined ? undefined : executor.read().snapshot.revision;
    this.offset = this.leaseRevision === undefined ? 0 : this.leaseRevision + 1;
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
      const mounted = this.committedRead !== undefined || this.leaseRevision !== undefined;
      const priorRead = this.committedRead;
      const priorOwner = leaseOwners.get(this.lease);
      if (this.disposed || (this.committedRead && priorOwner !== this.owner)) {
        throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeScenePatchRevisionMismatch });
      }
      const first = this.committedRead === undefined;
      const revision = message.revision + this.offset;
      const incoming =
        this.offset === 0
          ? message
          : message.kind === 'snapshot'
            ? { ...message, revision }
            : { ...message, baseRevision: message.baseRevision + this.offset, revision };
      if (
        first &&
        this.options.backend === 'svg' &&
        this.options.expectedInitialScene !== undefined &&
        (incoming.kind !== 'snapshot' || !isRuntimeStructurallyEqual(this.options.expectedInitialScene, incoming.scene))
      ) {
        throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererInitialFrameMismatch });
      }
      const sameCompilation = incoming.kind === 'patch' && incoming.patches.length === 0 && incoming.root === undefined;
      const token = this.executor.prepare(
        incoming,
        prepareRuntimeConfig(this.options.configuration()),
        !mounted ? (this.options.mountMode ?? 'create') : undefined,
      );
      let committed = false;
      return {
        commit: () => {
          token.commit();
          this.committedRead = snapshotRendererRead(this.executor.read(), this.animationControlsCache);
          leaseOwners.set(this.lease, this.owner);
          committed = true;
        },
        rollback: () => {
          committed = false;
          try {
            token.rollback();
          } finally {
            this.committedRead = priorRead;
            if (priorOwner === undefined) leaseOwners.delete(this.lease);
            else leaseOwners.set(this.lease, priorOwner);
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
                  outcome: incoming.kind === 'patch' ? 'incremental' : 'full',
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
    if (
      leaseOwners.get(this.lease) === this.owner ||
      (leaseOwners.get(this.lease) === undefined && this.options.rendererLease === undefined)
    ) {
      this.disposeInProgress = true;
      try {
        this.executor.dispose();
        leaseOwners.delete(this.lease);
      } finally {
        this.disposeInProgress = false;
      }
    }
  }
}

/**
 * 根据输入后端类型创建内置 SVG 或 Canvas 渲染器句柄
 * @param input 包含后端类型、宿主 DOM 元素与不可变选项的工厂输入
 * @returns 与输入后端对应的内置渲染器句柄
 */
export const createBuiltinRenderer = ((input: InputRendererFactory) =>
  input.backend === 'svg'
    ? createBuiltinSvgRenderer(input.host, input.immutableOptions)
    : createBuiltinCanvasRenderer(input.host, input.immutableOptions)) as RendererFactory;

/**
 * 创建绑定到单个 SVG 或 Canvas 宿主的事务式提交目标
 * @description 负责校验宿主与渲染器归属、协调租约交接、回滚失败提交并冻结对外读取的动画控制器
 * @param input 宿主元素、渲染器工厂、运行时配置读取器与可选租约等参数
 * @returns 包含事务提交协议、已提交状态读取方法与租约句柄的目标对象
 * @throws `RetikzRenderError`（`RuntimeParticipantInputInvalid` / `RuntimeRendererInvalid`）输入宿主非法或工厂返回的渲染器与宿主不匹配时抛出
 */
export const createRenderTarget = (input: RenderTargetOptions): RenderTarget => {
  let options: RenderTargetOptions;
  try {
    options = { ...input, backend: input.backend, host: input.host } as RenderTargetOptions;
  } catch (cause) {
    throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeParticipantInputInvalid, cause });
  }
  if (!(options.backend === 'svg' ? isSvgHost(options.host) : isCanvasHost(options.host)))
    throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeParticipantInputInvalid, cause: options });
  const renderer =
    options.rendererLease?.renderer ??
    (options.backend === 'svg'
      ? options.rendererFactory({ backend: 'svg', host: options.host, immutableOptions: options.immutableOptions })
      : options.rendererFactory({ backend: 'canvas', host: options.host, immutableOptions: options.immutableOptions }));
  if (!isRetikzRendererForHost(renderer, options)) {
    let disposeFailure: unknown;
    if (options.rendererLease === undefined) {
      try {
        getRendererExecutor(renderer)?.dispose();
      } catch (cause) {
        disposeFailure = cause;
      }
    }
    throw new RetikzRenderError({
      code: RetikzRenderErrorCode.RuntimeRendererInvalid,
      cause: { renderer, disposeFailure },
    });
  }
  const executor = getRendererExecutor(renderer);
  if (executor === undefined) throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererInvalid });
  const lease = options.rendererLease ?? Object.freeze({ renderer });
  const controller = new RenderTargetController(options, executor, lease);

  return {
    target: controller.target,
    lease: controller.lease,
    read: () => controller.read(),
  };
};
