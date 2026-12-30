import type { PaintValue, ScenePrimitive, SceneResource } from '@retikz/core';
import type { PerformanceTraceSink } from '@retikz/foundation';

import type { RenderWarning } from '../../_shared';
import { CanvasStateTracker } from './state';

/**
 * 单个图元的动画求值指示
 * @description `mode: 'skip'` 时跳过该图元的全部动画并按静态外观绘制；`mode: 'at'` 时按指定时刻求值，`includeNonAutoplay` 决定是否同时应用手动、可见或事件触发的非自动播放轨道
 */
export type PrimitiveAnimationResolution =
  | {
      /** 动画求值模式：跳过动画并绘制静态外观 */
      mode: 'skip';
    }
  | {
      /** 动画求值模式：按指定时刻采样动画 */
      mode: 'at';
      /** 采样时刻（毫秒） */
      time: number;
      /** 是否同时采样非自动播放轨道（`manual` / `visible` / `{ onEvent }`） */
      includeNonAutoplay: boolean;
      /** 按非自动播放触发器键独立解析有效采样时刻；返回 `undefined` 表示该触发器轨道当前未激活 */
      resolveTriggerTime?: (triggerKey: string) => number | undefined;
    };

/** Canvas 场景绘制选项 */
export type DrawOptions = {
  /** 可选的性能追踪回调，在一次完整绘制后报告访问到的图元数量 */
  trace?: PerformanceTraceSink;
  /** 接收渲染降级告警；省略时仅在开发环境写入 `console.warn` */
  onWarn?: (warning: RenderWarning) => void;
  /**
   * 用来解析 `currentColor` 的实际颜色值
   * @description Canvas 无法自动继承 DOM 的 CSS `color`；省略时保留 `currentColor` 原值
   */
  currentColor?: string;
  /**
   * 解析 CSS 自定义属性（如 `'--primary'`）的回调，供 Canvas 统一解析 `var(...)` 颜色表达式
   * @description 浏览器 `renderToCanvas` 默认读取宿主计算样式；省略时仍会展开 `var(--name, fallback)` 中的回退值，无法解析的变量经 `onWarn` 告警并跳过
   */
  resolveCssVar?: (name: string) => string | undefined;
  /**
   * 按图片地址同步读取已解码图片的回调，用于绘制图片填充与描边
   * @description 返回 `null` 时本帧跳过该图片绘制，待图片加载完成后由宿主触发重绘；省略时跳过绘制并报告 `'paint'` 告警
   */
  getImage?: (href: string) => CanvasImageSource | null;
  /**
   * 创建指定尺寸离屏 2D 绘图上下文的工厂，用于绘制图案填充、图片描边和非均匀渐变描边
   * @description 省略或返回 `null` 时，图案填充与图片描边会跳过并告警，非均匀渐变描边会告警并退回原生近似
   */
  createOffscreen?: (width: number, height: number) => CanvasRenderingContext2D | null;
  /**
   * 动画绘制时刻（毫秒）
   * @description 传入时绘制该时刻的动画帧；省略时绘制静态外观
   */
  time?: number;
};

/** Canvas 运行时专用的按图元与根镜头虚拟时钟覆盖选项（不对外暴露） */
export type CanvasVirtualClockOptions = {
  /** 场景根镜头动画的独立绘制时刻（毫秒）；省略时复用 `time` */
  rootAnimationTime?: number;
  /** 是否允许场景根镜头动画采样 `manual` 触发轨道（全局 `play()` / `seek()` 激活后为 `true`） */
  includeManualCamera?: boolean;
  /** 按场景根镜头非自动播放触发器键（`'manual'` / `'visible'` / `'event:<name>'`）解析有效采样时刻；返回 `undefined` 表示该触发器当前未激活 */
  resolveCameraTriggerTime?: (triggerKey: string) => number | undefined;
  /**
   * 按元素 ID 解析单个图元的动画模式与时刻，用于支持按元素独立控制的播放时钟
   * @description 省略时统一使用 `time` 且仅播放自动触发轨道
   */
  resolvePrimitiveAnimation?: (id: string | undefined) => PrimitiveAnimationResolution;
};

/** 包含内部虚拟时钟解析钩子的完整 Canvas 绘制选项 */
export type InternalDrawOptions = DrawOptions & CanvasVirtualClockOptions;

/** 单帧缓存的已解析渐变色标与角度线段，避免同资源重复解析颜色与三角函数 */
export type PreparedCanvasGradient = Readonly<{
  /** 已解析 `currentColor`/`var()` 与 stop opacity 的色标串数组 */
  stops: ReadonlyArray<string>;
  /** 线性渐变对应的单位方框起点/终点坐标 */
  line?: Readonly<{ x1: number; y1: number; x2: number; y2: number }>;
}>;

/** 单次 Canvas 场景绘制周期内恒定的只读环境（L1） */
export type CanvasDrawEnv = Readonly<{
  /** 本次绘制生效的内部绘制选项 */
  options: InternalDrawOptions;
  /** 当前场景的资源只读索引表，按资源 ID 查找填充与裁剪定义 */
  resources: ReadonlyMap<string, SceneResource>;
}>;

/** Canvas 树遍历与资源内容绘制的不可变局部上下文（L2） */
export type CanvasDrawContext = Readonly<{
  /** 当前图元或资源内容所属的宿主元素 ID，用于解析按元素隔离的动画时钟与动态图案缓存键 */
  hostId?: string;
  /** 是否正处于图案瓦片或箭头标头等资源内容绘制中；为 `true` 时不以局部图元 ID 覆盖宿主 `hostId` */
  isResourceContent: boolean;
  /** 资源内容中最近宿主路径传递下来的描边值，供内部 `contextStroke` 继承 */
  contextStroke?: PaintValue;
}>;

/** 单个 Canvas 2D 绘制目标的过程状态（L3，主画布与离屏图案画布各自独立） */
export type CanvasDrawState = {
  /** 当前绘制目标的 Canvas 2D 绘图上下文 */
  readonly context2d: CanvasRenderingContext2D;
  /** 当前目标上下文的单帧状态追踪器 */
  readonly tracker: CanvasStateTracker;
  /** 递归绘制单个场景图元的入口，供图案瓦片与端头箭头复用完整渲染流程 */
  readonly drawPrimitive: (
    runtime: CanvasDrawRuntime,
    primitive: ScenePrimitive,
    context?: CanvasDrawContext,
  ) => number;
};

/** 单个 Canvas 2D 绘制目标的纹理与字体缓存仓库（L3） */
export type CanvasDrawStore = {
  /** 本目标按纹理参数缓存的非均匀渐变描边 `CanvasPattern` 映射表 */
  readonly gradientPatternCache: Map<string, CanvasPattern>;
  /** 本目标按渐变资源 ID 缓存的已解析色标与角度线映射表 */
  readonly preparedGradientCache: Map<string, PreparedCanvasGradient>;
  /** 本次绘制内按资源 ID、配色与宿主共享的图案瓦片 `CanvasPattern` 映射表；不可用时记为 `undefined` */
  readonly tilePatternCache: Map<string, CanvasPattern | undefined>;
  /** 本目标单帧最近一次构造的文本字体缓存 */
  readonly fontCache: { style?: string; weight?: string | number; size?: number; family?: string; value?: string };
};

/** 单次 Canvas 绘制的稳态运行时桶，按 `env` / `state` / `store` 分桶，不含 L2 `context` */
export type CanvasDrawRuntime = {
  /** 本次场景绘制共享的只读环境 */
  readonly env: CanvasDrawEnv;
  /** 当前画布上下文的过程状态与追踪器 */
  readonly state: CanvasDrawState;
  /** 当前画布上下文的纹理与字体缓存仓库 */
  readonly store: CanvasDrawStore;
};

/** 场景根部的初始只读 Canvas 局部上下文 */
export const ROOT_CANVAS_DRAW_CONTEXT: CanvasDrawContext = Object.freeze({
  hostId: undefined,
  isResourceContent: false,
  contextStroke: undefined,
});

/** 为当前图元派生局部上下文；静态或宿主未变时直接复用原 `context` 引用 */
export const deriveCanvasDrawContext = (
  context: CanvasDrawContext,
  primitiveId: string | undefined,
): CanvasDrawContext =>
  context.isResourceContent || primitiveId === undefined || primitiveId === context.hostId
    ? context
    : { hostId: primitiveId, isResourceContent: false, contextStroke: context.contextStroke };

/** 若图元的填充或描边为 `contextStroke`，则替换为当前局部上下文继承的描边值；否则原样返回 */
export const resolveContextStrokePrimitive = (
  primitive: ScenePrimitive,
  contextStroke: PaintValue | undefined,
): ScenePrimitive => {
  if (primitive.type === 'group' || primitive.type === 'text') return primitive;
  const fillIsContext = typeof primitive.fill === 'object' && primitive.fill.kind === 'contextStroke';
  const strokeIsContext = typeof primitive.stroke === 'object' && primitive.stroke.kind === 'contextStroke';
  if (!fillIsContext && !strokeIsContext) return primitive;

  const inherited = contextStroke ?? 'none';
  return {
    ...primitive,
    ...(fillIsContext ? { fill: inherited } : {}),
    ...(strokeIsContext ? { stroke: inherited } : {}),
  };
};

/** 单个图元在当前时钟设置下的有效动画求值参数 */
export type ActivePrimitiveAnimation = Readonly<{
  time: number;
  includeNonAutoplay: boolean;
  resolveTriggerTime?: (triggerKey: string) => number | undefined;
}>;

/** 解析图元在当前时钟下是否需要应用动画及其采样时刻；无动画、跳过或无有效时刻时返回 `undefined` */
export const resolveActivePrimitiveAnimation = (
  primitive: ScenePrimitive,
  hostId: string | undefined,
  clock: Pick<InternalDrawOptions, 'time' | 'resolvePrimitiveAnimation'>,
): ActivePrimitiveAnimation | undefined => {
  if (primitive.animations === undefined || primitive.animations.length === 0) return undefined;
  const resolution = clock.resolvePrimitiveAnimation?.(hostId);
  if (resolution?.mode === 'skip') return undefined;
  const time = resolution?.mode === 'at' ? resolution.time : clock.time;
  if (time === undefined) return undefined;

  return {
    time,
    includeNonAutoplay: resolution?.mode === 'at' ? resolution.includeNonAutoplay : false,
    resolveTriggerTime: resolution?.mode === 'at' ? resolution.resolveTriggerTime : undefined,
  };
};

/** 为单个 2D 画布上下文构造按 `env` / `state` / `store` 分桶的稳态运行时；离屏图案画布复用外层 `env` 与 `tilePatternCache` */
export const createCanvasDrawRuntime = (
  env: CanvasDrawEnv,
  context2d: CanvasRenderingContext2D,
  drawPrimitive: CanvasDrawState['drawPrimitive'],
  tilePatternCache: Map<string, CanvasPattern | undefined> = new Map(),
): CanvasDrawRuntime => ({
  env,
  state: {
    context2d,
    tracker: new CanvasStateTracker(context2d),
    drawPrimitive,
  },
  store: {
    gradientPatternCache: new Map(),
    preparedGradientCache: new Map(),
    tilePatternCache,
    fontCache: {},
  },
});
