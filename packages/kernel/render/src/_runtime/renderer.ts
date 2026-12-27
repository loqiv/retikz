import type { ValueOf } from '@retikz/foundation';
import type { ReconcilerPreparedCommit, SceneCommit } from '@retikz/reconciler';

import type { AnimationControls } from '../_animation';
import { isRetikzRenderError, RetikzRenderError, RetikzRenderErrorCode } from '../error';
import type { InputRenderRuntimeConfig } from './config';
import { RenderSceneFrame } from './frame';
import type { PreparedSceneFrame, SceneRuntimeSnapshot } from './frame';

/** 渲染后端模式枚举 */
export const RenderMode = {
  /** SVG 矢量 DOM 渲染后端 */
  Svg: 'svg',
  /** Canvas 2D 位图渲染后端 */
  Canvas: 'canvas',
} as const;

/** 渲染后端模式取值 */
export type RenderMode = ValueOf<typeof RenderMode>;

/** 渲染器支持的宿主 DOM 元素类型 */
export type RendererHost = SVGSVGElement | HTMLCanvasElement;

/** SVG 渲染器在挂载生命周期内固定不变的初始化选项 */
export type SvgRendererOptions = Readonly<{
  /** 资源与动画标识符前缀，用于隔离同页多个实例 */
  idPrefix: string;
}>;

/** Canvas 渲染器在挂载生命周期内固定不变的初始化选项 */
export type CanvasRendererOptions = Readonly<{
  /** 挂载时锁定的设备像素比；省略时自动读取宿主环境值 */
  devicePixelRatio?: number;
}>;

/** SVG 宿主的渲染目标绑定输入 */
export type InputSvgRenderHost = Readonly<{
  /** 标识 SVG 渲染后端 */
  backend: typeof RenderMode.Svg;
  /** 渲染目标关联的 SVG 根元素 */
  host: SVGSVGElement;
  /** 挂载生命周期内固定的 SVG 后端选项 */
  options: SvgRendererOptions;
}>;

/** Canvas 宿主的渲染目标绑定输入 */
export type InputCanvasRenderHost = Readonly<{
  /** 标识 Canvas 渲染后端 */
  backend: typeof RenderMode.Canvas;
  /** 渲染目标关联的 Canvas 根元素 */
  host: HTMLCanvasElement;
  /** 挂载生命周期内固定的 Canvas 后端选项 */
  options?: CanvasRendererOptions;
}>;

/** 宿主与后端初始化选项的判别输入联合 */
export type InputRenderHost = InputSvgRenderHost | InputCanvasRenderHost;

/** 宿主可读取的最近已提交渲染状态 */
export type RendererRead = Readonly<{
  /** 运行时维护的已提交场景与拓扑快照 */
  snapshot: SceneRuntimeSnapshot;
  /** 与当前已提交版本对应的动画控制器 */
  animation?: AnimationControls;
}>;

/** 内置后端提交后返回的轻量回执，完整场景快照由执行器统一维护 */
export type RendererReceipt = Readonly<{
  /** 最近成功提交到宿主的场景修订号 */
  revision: number;
  /** 与该修订版本对应的动画控制器 */
  animation?: AnimationControls;
}>;

type PrepareFrame = (
  message: SceneCommit,
  snapshot: SceneRuntimeSnapshot,
  config: InputRenderRuntimeConfig,
  frame: Pick<PreparedSceneFrame, 'rootOf' | 'visitChanges'>,
) => ReconcilerPreparedCommit;

const HOST_CONSTRUCTORS: Readonly<Record<RenderMode, 'SVGSVGElement' | 'HTMLCanvasElement'>> = {
  [RenderMode.Svg]: 'SVGSVGElement',
  [RenderMode.Canvas]: 'HTMLCanvasElement',
};

/** 判断值是否为指定渲染后端对应的宿主 DOM 元素，兼容跨窗口环境与无 DOM 构造器测试环境 */
export const isHostElement = (value: unknown, backend: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false;
  if (backend !== RenderMode.Svg && backend !== RenderMode.Canvas) return false;

  const constructorName = HOST_CONSTRUCTORS[backend];
  const constructor = Reflect.get(globalThis, constructorName);
  if (typeof constructor === 'function') {
    if (value instanceof constructor) return true;
    const realmConstructor = Reflect.get(Reflect.get(value, 'ownerDocument') ?? {}, 'defaultView')?.[constructorName];
    return typeof realmConstructor === 'function' && value instanceof realmConstructor;
  }

  return Reflect.get(value, 'tagName')?.toString().toLowerCase() === backend;
};

/** 依次执行全部清理任务，全部尝试完成后重抛首个捕获的异常 */
export const runBestEffortCleanup = (cleanups: ReadonlyArray<() => void>): void => {
  let failed = false;
  let firstCause: unknown;

  for (const cleanup of cleanups) {
    try {
      cleanup();
    } catch (cause) {
      if (!failed) {
        failed = true;
        firstCause = cause;
      }
    }
  }

  if (failed) throw firstCause;
};

/** 维护内置渲染器的存活状态机、候选帧一致性与回执校验 */
export class RendererExecutor {
  private readonly frame = new RenderSceneFrame();
  private state: 'live' | 'disposing' | 'disposed' = 'live';
  private cleanupInProgress = false;

  constructor(
    private readonly prepareFrame: PrepareFrame,
    private readonly readReceipt: () => RendererReceipt,
    private readonly disposeHost: () => void,
  ) {}

  prepare(message: SceneCommit, config: InputRenderRuntimeConfig): ReconcilerPreparedCommit {
    this.assertLive();
    const baseline = this.frame.snapshot;
    const candidate = this.frame.prepare(message);
    const hostCommit = this.prepareFrame(message, candidate.snapshot, config, candidate);
    return {
      commit: () => {
        this.assertLive();
        if (this.frame.snapshot !== baseline) {
          throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeScenePatchRevisionMismatch });
        }
        hostCommit.commit();
        candidate.commit();
      },
      rollback: () => {
        candidate.rollback();
        hostCommit.rollback();
      },
      dispose: () => hostCommit.dispose(),
    };
  }

  read(): RendererRead {
    this.assertLive();
    try {
      const receipt = this.readReceipt();
      const snapshot = this.frame.snapshot;
      if (!snapshot || receipt.revision !== snapshot.revision) {
        throw new RetikzRenderError({
          code: RetikzRenderErrorCode.RuntimeScenePatchSnapshotMismatch,
          cause: receipt,
        });
      }
      return { snapshot, animation: receipt.animation };
    } catch (cause) {
      if (isRetikzRenderError(cause)) throw cause;
      throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeScenePatchSnapshotMismatch, cause });
    }
  }

  dispose(): void {
    if (this.state === 'disposed' || this.cleanupInProgress) return;

    this.state = 'disposing';
    this.cleanupInProgress = true;
    try {
      this.disposeHost();
      this.frame.clear();
      this.state = 'disposed';
    } finally {
      this.cleanupInProgress = false;
    }
  }

  private assertLive(): void {
    if (this.state !== 'live') throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererDisposed });
  }
}
