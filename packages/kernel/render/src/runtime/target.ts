import type { Scene } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { PerformanceTraceSink } from '@retikz/foundation';
import type { ReconcilerCommitTarget } from '@retikz/reconciler';

import { RenderTracePhase, RenderTraceUnit } from '../_shared';
import { isRetikzRenderError, RetikzRenderError, RetikzRenderErrorCode } from '../error';
import { prepareRuntimeConfig } from './_shared';
import type { InputRenderRuntimeConfig } from './_shared';
import { createBuiltinCanvasRenderer } from './canvas';
import { isHostElement, RenderMode } from './renderer';
import type { InputCanvasRenderHost, InputSvgRenderHost, RendererExecutor, RendererRead } from './renderer';
import { createBuiltinSvgRenderer } from './svg';

/** `createRenderTarget` 的配置项，用于将协调器提交接入保留式 DOM 宿主 */
export type RenderTargetOptions = Readonly<{
  /** 每次准备提交时读取当前运行时配置的回调 */
  configuration: () => InputRenderRuntimeConfig;
  /** 宿主提交阶段的可选性能追踪回调 */
  trace?: PerformanceTraceSink;
}> &
  (
    | (InputSvgRenderHost &
        Readonly<{
          /** 接管 SVG 宿主时用于校验首帧一致性的预期场景 */
          expectedInitialScene?: Scene;
        }>)
    | InputCanvasRenderHost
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

/** 管理单宿主提交目标的已提交读取快照、事务回滚与释放重入守卫 */
class RenderTargetController {
  readonly target: ReconcilerCommitTarget;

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
        (message.kind !== 'snapshot' || !isJsonStructurallyEqual(this.options.expectedInitialScene, message.scene))
      ) {
        throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererInitialFrameMismatch });
      }
      const sameCompilation = message.kind === 'patch' && message.patches.length === 0 && message.root === undefined;
      const token = this.executor.prepare(message, prepareRuntimeConfig(this.options.configuration()));
      let committed = false;
      return {
        commit: () => {
          token.commit();
          this.committedRead = this.executor.read();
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

/** 使用指定内部执行器创建提交目标（仅供包内测试注入） */
export const createRenderTargetWithExecutor = (
  input: RenderTargetOptions,
  executor: RendererExecutor,
): RenderTarget => {
  const controller = new RenderTargetController(input, executor);

  return {
    target: controller.target,
    read: () => controller.read(),
  };
};

/**
 * 创建绑定到单个 SVG 或 Canvas 宿主的事务式提交目标
 * @description 负责校验宿主元素归属、协调事务提交与回滚并暴露最近已提交读取状态
 * @param input 宿主元素、后端选项与运行时配置读取器等参数
 * @returns 包含事务提交协议与已提交状态读取方法的目标对象
 * @throws `RetikzRenderError`（`RuntimeParticipantInputInvalid`）输入宿主与后端类型不匹配时抛出
 */
export const createRenderTarget = (input: RenderTargetOptions): RenderTarget => {
  if (!isHostElement(input.host, input.backend))
    throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeParticipantInputInvalid, cause: input });
  const executor =
    input.backend === RenderMode.Svg
      ? createBuiltinSvgRenderer(input.host, input.options)
      : createBuiltinCanvasRenderer(input.host, input.options ?? {});

  return createRenderTargetWithExecutor(input, executor);
};
