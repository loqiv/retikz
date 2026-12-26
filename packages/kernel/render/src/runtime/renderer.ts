import type { ValueOf } from '@retikz/foundation';
import type { ReconcilerPreparedCommit, SceneCommit } from '@retikz/reconciler';

import type { AnimationControls } from '../_animation';
import { isRetikzRenderError, RetikzRenderError, RetikzRenderErrorCode } from '../error';
import type { InputRenderRuntimeConfig, PreparedSceneFrame, SceneRuntimeSnapshot } from './_shared';
import { RenderSceneFrame } from './_shared';

/** 渲染后端模式枚举 */
export const RenderMode = {
  /** SVG 矢量 DOM 渲染后端 */
  Svg: 'svg',
  /** Canvas 2D 位图渲染后端 */
  Canvas: 'canvas',
} as const;

/** 渲染后端模式取值 */
export type RenderMode = ValueOf<typeof RenderMode>;

/** 首次挂载宿主时的接入模式枚举 */
export const RenderMountMode = {
  /** 重建宿主内容 */
  Create: 'create',
  /** 接管已有服务端渲染 DOM */
  Adopt: 'adopt',
} as const;

/** 首次挂载宿主时的接入模式取值 */
export type RenderMountMode = ValueOf<typeof RenderMountMode>;

/** 渲染器支持的宿主 DOM 元素类型 */
export type RendererHost = SVGSVGElement | HTMLCanvasElement;

/** SVG 渲染器在挂载生命周期内固定不变的初始化选项 */
export type SvgRendererOptions = Readonly<{
  /** 标识 SVG 渲染后端 */
  backend: typeof RenderMode.Svg;
  /** 资源与动画标识符前缀，用于隔离同页多个实例 */
  idPrefix: string;
  /**
   * 首次挂载宿主时的接入模式；`'create'` 重建宿主内容，`'adopt'` 接管已有服务端渲染 DOM
   * @default 'create'
   */
  mountMode?: RenderMountMode;
}>;

/** Canvas 渲染器在挂载生命周期内固定不变的初始化选项 */
export type CanvasRendererOptions = Readonly<{
  /** 标识 Canvas 渲染后端 */
  backend: typeof RenderMode.Canvas;
  /** 资源与动画标识符前缀，用于隔离同页多个实例 */
  idPrefix: string;
  /** 挂载时锁定的设备像素比；省略时自动读取宿主环境值 */
  devicePixelRatio?: number;
}>;

/** 自定义渲染器提交后返回的轻量回执，完整场景快照由运行时统一维护 */
export type RendererReceipt = Readonly<{
  /** 最近成功提交到宿主的场景修订号 */
  revision: number;
  /** 与该修订版本对应的动画控制器 */
  animation?: AnimationControls;
}>;

/** 宿主可读取的最近已提交渲染状态 */
export type RendererRead = Readonly<{
  /** 运行时维护的已提交场景与拓扑快照 */
  snapshot: SceneRuntimeSnapshot;
  /** 与当前已提交版本对应的动画控制器 */
  animation?: AnimationControls;
}>;

/** 自定义渲染器实现需提供的公共生命周期契约 */
export type RendererDefinitionBase = Readonly<{
  /** 准备一次完整快照或增量补丁提交 */
  prepare: (message: SceneCommit, config: InputRenderRuntimeConfig) => ReconcilerPreparedCommit;
  /** 读取当前已提交到宿主的修订号与动画控制器回执 */
  read: () => RendererReceipt;
  /** 释放渲染器持有的监听、动画与宿主资源 */
  dispose: () => void;
}>;

type SvgHostBinding = Readonly<{
  /** 标识 SVG 渲染后端 */
  backend: typeof RenderMode.Svg;
  /** 当前渲染器关联的 SVG 根元素 */
  host: SVGSVGElement;
}>;

type CanvasHostBinding = Readonly<{
  /** 标识 Canvas 渲染后端 */
  backend: typeof RenderMode.Canvas;
  /** 当前渲染器关联的 Canvas 根元素 */
  host: HTMLCanvasElement;
}>;

/** 自定义 SVG 渲染器的定义输入 */
export type InputSvgRendererDefinition = RendererDefinitionBase & SvgHostBinding;

/** 自定义 Canvas 渲染器的定义输入 */
export type InputCanvasRendererDefinition = RendererDefinitionBase & CanvasHostBinding;

/** 自定义渲染器的定义输入联合 */
export type InputRendererDefinition = InputSvgRendererDefinition | InputCanvasRendererDefinition;

declare const rendererBrand: unique symbol;

/** 已注册渲染器令牌的公共字段 */
export type RendererTokenBase = Readonly<{
  /** 用于区分已注册渲染器令牌的名义类型标记 */
  [rendererBrand]: true;
}>;

/** 已注册 SVG 渲染器的不可伪造句柄 */
export type SvgRenderer = RendererTokenBase & SvgHostBinding;

/** 已注册 Canvas 渲染器的不可伪造句柄 */
export type CanvasRenderer = RendererTokenBase & CanvasHostBinding;

/** 已注册渲染器的句柄联合 */
export type Renderer = SvgRenderer | CanvasRenderer;

/** SVG 渲染器工厂函数的输入 */
export type InputSvgRendererFactory = SvgHostBinding &
  Readonly<{
    /** 挂载生命周期内固定的 SVG 后端选项 */
    options: SvgRendererOptions;
  }>;

/** Canvas 渲染器工厂函数的输入 */
export type InputCanvasRendererFactory = CanvasHostBinding &
  Readonly<{
    /** 挂载生命周期内固定的 Canvas 后端选项 */
    options: CanvasRendererOptions;
  }>;

/** 渲染器工厂函数的判别输入，按后端类型匹配宿主元素与初始化选项 */
export type InputRendererFactory = InputSvgRendererFactory | InputCanvasRendererFactory;

/** 供上层适配器注入的渲染器工厂函数，按后端类型创建对应的渲染器句柄 */
export type RendererFactory = {
  /** 创建 SVG 渲染器句柄 */
  (input: InputSvgRendererFactory): SvgRenderer;
  /** 创建 Canvas 渲染器句柄 */
  (input: InputCanvasRendererFactory): CanvasRenderer;
};

type PrepareFrame = (
  message: SceneCommit,
  snapshot: SceneRuntimeSnapshot,
  config: InputRenderRuntimeConfig,
  frame: Pick<PreparedSceneFrame, 'rootOf' | 'visitChanges'>,
) => ReconcilerPreparedCommit;

type RendererRegistration =
  | Omit<InputSvgRendererDefinition, 'prepare'>
  | Omit<InputCanvasRendererDefinition, 'prepare'>;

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

/** 维护已注册渲染器的注册表、存活状态机、候选帧一致性与回执校验 */
export class RendererExecutor {
  private static readonly registry = new WeakMap<object, RendererExecutor>();

  /** 注册内置或自定义渲染器，返回冻结的不可伪造渲染器句柄 */
  static register(input: Omit<InputSvgRendererDefinition, 'prepare'>, prepareFrame: PrepareFrame): SvgRenderer;
  static register(input: Omit<InputCanvasRendererDefinition, 'prepare'>, prepareFrame: PrepareFrame): CanvasRenderer;
  static register(input: RendererRegistration, prepareFrame: PrepareFrame): Renderer;
  static register(input: RendererRegistration, prepareFrame: PrepareFrame): Renderer {
    const { backend, host, read, dispose } = input;
    if (!isHostElement(host, backend)) {
      throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererInvalid, cause: input });
    }

    const token = Object.freeze({
      backend,
      host,
    }) as Renderer;

    RendererExecutor.registry.set(token, new RendererExecutor(prepareFrame, read, dispose));

    return token;
  }

  /** 读取已注册渲染器句柄对应的内部执行器 */
  static from(renderer: unknown): RendererExecutor | undefined {
    return typeof renderer === 'object' && renderer !== null ? RendererExecutor.registry.get(renderer) : undefined;
  }

  private readonly frame = new RenderSceneFrame();
  private state: 'live' | 'disposing' | 'disposed' = 'live';
  private cleanupInProgress = false;

  private constructor(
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

/**
 * 注册自定义渲染器实现并返回受运行时校验的渲染器句柄
 * @description 会校验宿主元素与后端类型是否匹配，并为提交阶段附加修订号一致性检查与释放态保护
 * @param input 包含后端类型、宿主元素与生命周期回调的渲染器定义
 * @returns 与输入后端对应的渲染器句柄
 * @throws `RetikzRenderError`（`RuntimeRendererInvalid`）宿主元素与后端不匹配或定义无效时抛出
 */
export function defineRenderer(input: InputSvgRendererDefinition): SvgRenderer;
export function defineRenderer(input: InputCanvasRendererDefinition): CanvasRenderer;
export function defineRenderer(input: InputRendererDefinition): Renderer;
export function defineRenderer(input: InputRendererDefinition): Renderer {
  try {
    return RendererExecutor.register(input, (message, _snapshot, config) => input.prepare(message, config));
  } catch (cause) {
    if (isRetikzRenderError(cause)) throw cause;
    throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererInvalid, cause });
  }
}
