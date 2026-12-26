import type { ValueOf } from '@retikz/foundation';
import type { ReconcilerPreparedCommit, SceneCommit } from '@retikz/reconciler';

import type { AnimationControls } from '../_animation';
import { isRetikzRenderError, RetikzRenderError, RetikzRenderErrorCode } from '../error';
import type { InputRenderRuntimeConfig } from './config';
import type { PreparedSceneFrame, SceneRuntimeSnapshot } from './scene-frame';
import { RenderSceneFrame } from './scene-frame';

/** 渲染器支持的增量更新能力等级 */
export const RendererCapability = {
  /** 不支持增量补丁，每次更新按完整场景重绘 */
  None: 'none',
  /** 支持按顶层分组粒度增量更新 */
  Group: 'group',
  /** 支持按单个图元实体粒度增量更新 */
  Entity: 'entity',
} as const;

/** 渲染器增量更新能力等级取值 */
export type RendererCapability = ValueOf<typeof RendererCapability>;

/** 渲染器支持的宿主 DOM 元素类型 */
export type RendererHost = SVGSVGElement | HTMLCanvasElement;

/** SVG 渲染器在挂载生命周期内固定不变的初始化选项 */
export type SvgRendererImmutableOptions = Readonly<{
  /** 标识 SVG 渲染后端 */
  backend: 'svg';
  /** 资源与动画标识符前缀，用于隔离同页多个实例 */
  idPrefix: string;
}>;

/** Canvas 渲染器在挂载生命周期内固定不变的初始化选项 */
export type CanvasRendererImmutableOptions = Readonly<{
  /** 标识 Canvas 渲染后端 */
  backend: 'canvas';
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
  /** 渲染器支持的最高增量更新粒度 */
  capability: RendererCapability;
  /**
   * 准备一次完整快照或增量补丁提交
   * @description `mode` 仅在首次接入宿主时传入，区分新建内容（`'create'`）与接管已有内容（`'adopt'`）
   */
  prepare: (
    message: SceneCommit,
    config: InputRenderRuntimeConfig,
    mode?: 'create' | 'adopt',
  ) => ReconcilerPreparedCommit;
  /** 读取当前已提交到宿主的修订号与动画控制器回执 */
  read: () => RendererReceipt;
  /** 释放渲染器持有的监听、动画与宿主资源 */
  dispose: () => void;
}>;

/** 自定义 SVG 渲染器的定义输入 */
export type InputSvgRendererDefinition = RendererDefinitionBase &
  Readonly<{
    /** 标识 SVG 渲染后端 */
    backend: 'svg';
    /** 当前渲染器持有的 SVG 根元素 */
    host: SVGSVGElement;
  }>;

/** 自定义 Canvas 渲染器的定义输入 */
export type InputCanvasRendererDefinition = RendererDefinitionBase &
  Readonly<{
    /** 标识 Canvas 渲染后端 */
    backend: 'canvas';
    /** 当前渲染器持有的 Canvas 根元素 */
    host: HTMLCanvasElement;
  }>;

/** 自定义渲染器的定义输入联合 */
export type InputRendererDefinition = InputSvgRendererDefinition | InputCanvasRendererDefinition;

declare const rendererBrand: unique symbol;

/** 已注册渲染器令牌的公共字段 */
export type RendererTokenBase = Readonly<{
  /** 渲染器支持的最高增量更新粒度 */
  capability: RendererCapability;
  /** 用于区分已注册渲染器令牌的名义类型标记 */
  [rendererBrand]: true;
}>;

/** 已注册 SVG 渲染器的不可伪造句柄 */
export type SvgRenderer = RendererTokenBase &
  Readonly<{
    /** 标识 SVG 渲染后端 */
    backend: 'svg';
    /** 当前渲染器关联的稳定 SVG 根元素 */
    host: SVGSVGElement;
  }>;

/** 已注册 Canvas 渲染器的不可伪造句柄 */
export type CanvasRenderer = RendererTokenBase &
  Readonly<{
    /** 标识 Canvas 渲染后端 */
    backend: 'canvas';
    /** 当前渲染器关联的稳定 Canvas 根元素 */
    host: HTMLCanvasElement;
  }>;

/** 已注册渲染器的句柄联合 */
export type Renderer = SvgRenderer | CanvasRenderer;

/** 渲染后端名称联合（`'svg'` 或 `'canvas'`） */
export type RenderMode = Renderer['backend'];

/** 渲染器工厂函数的判别输入，按后端类型匹配宿主元素与不可变选项 */
export type InputRendererFactory =
  | Readonly<{
      /** 选择与宿主元素匹配的渲染后端 */
      backend: 'svg';
      /** 工厂创建的渲染器所关联的 SVG 根元素 */
      host: SVGSVGElement;
      /** 挂载生命周期内固定的 SVG 后端参数 */
      immutableOptions: SvgRendererImmutableOptions;
    }>
  | Readonly<{
      /** 选择与宿主元素匹配的渲染后端 */
      backend: 'canvas';
      /** 工厂创建的渲染器所关联的 Canvas 根元素 */
      host: HTMLCanvasElement;
      /** 挂载生命周期内固定的 Canvas 后端参数 */
      immutableOptions: CanvasRendererImmutableOptions;
    }>;

/** 供上层适配器注入的渲染器工厂函数，按后端类型创建对应的渲染器句柄 */
export type RendererFactory = {
  /** 创建 SVG 渲染器句柄 */
  (input: Extract<InputRendererFactory, Readonly<{ backend: 'svg' }>>): SvgRenderer;
  /** 创建 Canvas 渲染器句柄 */
  (input: Extract<InputRendererFactory, Readonly<{ backend: 'canvas' }>>): CanvasRenderer;
};

/** 用于注册自定义渲染器的重载函数类型 */
export type DefineRenderer = {
  /** 注册自定义 SVG 渲染器并返回句柄 */
  (input: InputSvgRendererDefinition): SvgRenderer;
  /** 注册自定义 Canvas 渲染器并返回句柄 */
  (input: InputCanvasRendererDefinition): CanvasRenderer;
};

/** 运行时内部持有的渲染器执行器 */
type RendererExecutor = Pick<RendererDefinitionBase, 'dispose'> & {
  read: () => RendererRead;
  prepare: (
    message: SceneCommit,
    config: InputRenderRuntimeConfig,
    mode?: 'create' | 'adopt',
  ) => ReconcilerPreparedCommit;
};

type PrepareFrame = (
  message: SceneCommit,
  snapshot: SceneRuntimeSnapshot,
  config: InputRenderRuntimeConfig,
  mode: 'create' | 'adopt' | undefined,
  frame: Pick<PreparedSceneFrame, 'rootOf' | 'visitChanges'>,
) => ReconcilerPreparedCommit;

type RendererRegistration =
  | Omit<InputSvgRendererDefinition, 'prepare'>
  | Omit<InputCanvasRendererDefinition, 'prepare'>;

const rendererExecutors = new WeakMap<object, RendererExecutor>();

const isHostElement = (
  value: unknown,
  constructorName: 'SVGSVGElement' | 'HTMLCanvasElement',
  tagName: 'svg' | 'canvas',
): boolean => {
  if (typeof value !== 'object' || value === null) return false;

  const constructor = Reflect.get(globalThis, constructorName);
  if (typeof constructor === 'function') {
    if (value instanceof constructor) return true;
    const realmConstructor = Reflect.get(Reflect.get(value, 'ownerDocument') ?? {}, 'defaultView')?.[constructorName];
    return typeof realmConstructor === 'function' && value instanceof realmConstructor;
  }

  return Reflect.get(value, 'tagName')?.toString().toLowerCase() === tagName;
};

/** 维护已注册渲染器的存活状态机、候选帧一致性与回执校验 */
class RegisteredRendererExecutor implements RendererExecutor {
  private readonly frame = new RenderSceneFrame();
  private state: 'live' | 'disposing' | 'disposed' = 'live';
  private cleanupInProgress = false;

  constructor(
    private readonly prepareFrame: PrepareFrame,
    private readonly readReceipt: () => RendererReceipt,
    private readonly disposeHost: () => void,
  ) {}

  prepare(message: SceneCommit, config: InputRenderRuntimeConfig, mode?: 'create' | 'adopt'): ReconcilerPreparedCommit {
    this.assertLive();
    const baseline = this.frame.snapshot;
    const candidate = this.frame.prepare(message);
    const { prepareFrame } = this;
    const hostCommit = prepareFrame(message, candidate.snapshot, config, mode, candidate);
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
      const { readReceipt } = this;
      const receipt = readReceipt();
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
      const { disposeHost } = this;
      disposeHost();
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

const registerRenderer = (input: RendererRegistration, prepareFrame: PrepareFrame): Renderer => {
  const { backend, host, capability, read, dispose } = input;
  const runtimeBackend: unknown = backend;
  const validHost =
    runtimeBackend === 'svg'
      ? isHostElement(host, 'SVGSVGElement', 'svg')
      : runtimeBackend === 'canvas' && isHostElement(host, 'HTMLCanvasElement', 'canvas');
  if (!validHost) {
    throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererInvalid, cause: input });
  }

  const token = Object.freeze({
    backend,
    host,
    capability,
  }) as Renderer;
  const executor = new RegisteredRendererExecutor(prepareFrame, read, dispose);

  rendererExecutors.set(
    token,
    Object.freeze({
      prepare: (message, config, mode) => executor.prepare(message, config, mode),
      read: () => executor.read(),
      dispose: () => executor.dispose(),
    }),
  );

  return token;
};

const defineRendererImplementation = (input: InputRendererDefinition): Renderer => {
  try {
    return registerRenderer(input, (message, _snapshot, config, mode) => input.prepare(message, config, mode));
  } catch (cause) {
    if (isRetikzRenderError(cause)) throw cause;
    throw new RetikzRenderError({ code: RetikzRenderErrorCode.RuntimeRendererInvalid, cause });
  }
};

/** 判断值是否为 SVG 根元素，兼容跨窗口环境与无 DOM 构造器测试环境 */
export const isSvgHost = (value: unknown): value is SVGSVGElement => isHostElement(value, 'SVGSVGElement', 'svg');

/** 判断值是否为 Canvas 元素，兼容跨窗口环境与无 DOM 构造器测试环境 */
export const isCanvasHost = (value: unknown): value is HTMLCanvasElement =>
  isHostElement(value, 'HTMLCanvasElement', 'canvas');

/**
 * 注册自定义渲染器实现并返回受运行时校验的渲染器句柄
 * @description 会校验宿主元素与后端类型是否匹配，并为提交阶段附加修订号一致性检查与释放态保护
 * @param input 包含后端类型、宿主元素、增量能力与生命周期回调的渲染器定义
 * @returns 与输入后端对应的渲染器句柄
 * @throws `RetikzRenderError`（`RuntimeRendererInvalid`）宿主元素与后端不匹配或定义无效时抛出
 */
export const defineRenderer = defineRendererImplementation as DefineRenderer;

/**
 * 判断任意值是否为当前运行时注册生成的有效渲染器句柄
 * @param value 待检查的值
 * @returns 若该值是由 `defineRenderer` 或内置渲染器工厂创建的句柄则返回 `true`
 */
export const isRenderer = (value: unknown): value is Renderer =>
  typeof value === 'object' && value !== null && rendererExecutors.has(value);

/** 读取已注册渲染器句柄对应的内部执行器 */
export const getRendererExecutor = (renderer: Renderer): RendererExecutor | undefined =>
  rendererExecutors.get(renderer);

/** 注册内置渲染器，直接复用运行时维护的候选帧与变更遍历能力 */
export const defineBuiltinRenderer = registerRenderer as {
  (input: Omit<InputSvgRendererDefinition, 'prepare'>, prepare: PrepareFrame): SvgRenderer;
  (input: Omit<InputCanvasRendererDefinition, 'prepare'>, prepare: PrepareFrame): CanvasRenderer;
};
