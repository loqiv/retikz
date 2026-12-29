import type {
  CanonicalAnimationTrack,
  CanonicalDropShadow,
  PaintValue,
  PathCommand,
  ScenePrimitive,
} from '@retikz/core';
import { AnimationProperty } from '@retikz/core';

import { isAutoplayTrigger } from '../../../_animation';
import { hasCssVar, SvgOutputMode } from '../_shared';
import type { SvgNode } from '../_shared';

/** 几何形状图元联合（`rect` / `ellipse` / `path`） */
export type ShapePrimitive = Extract<ScenePrimitive, { type: 'rect' | 'ellipse' | 'path' }>;

/** 单份 SVG 文档构建周期内恒定的只读输出环境（L1） */
export type SvgEmitEnv = Readonly<{
  /** SVG 输出模式 */
  mode: SvgOutputMode;
  /** 是否开启实时动画 */
  animate: boolean;
  /** 静态截帧时刻（毫秒） */
  snapshotAt?: number;
}>;

/** SVG 树遍历与资源内容构建的不可变局部上下文（L2） */
export type SvgEmitContext = Readonly<{
  /** 资源使用处继承的播放宿主 */
  hostId?: string;
  /** 资源内容不将局部身份写入宿主 DOM 索引 */
  isResourceContent: boolean;
  /** 资源局部绘制上下文中最近路径的描边 */
  contextStroke?: PaintValue;
}>;

/** 单份 SVG 文档构建期间的过程装饰、字体收集与访问计数状态（L3） */
export type SvgEmitState = {
  /** 动画启用时为带动画轨道的图元附加样式类、交互数据或外层变换分组 */
  decorate?: (node: SvgNode, prim: ScenePrimitive) => SvgNode;
  /** `static` 模式下登记最终 `<text>` 节点字体分布与祖先依赖标记，供主字体提升去重 */
  onTextFont?: (node: SvgNode, fontFamily: string | undefined, blocksAutoHoist: boolean) => void;
  /** 主树图元访问计数回调 */
  onVisitPrimitive?: () => void;
};

/** 单份 SVG 文档构建期间的资源登记与路径序列化缓存仓库（L3） */
export type SvgEmitStore = {
  /** 将填充资源 ID 与当前宿主解析为带实例前缀的 `url(#...)` 引用；省略时回退到无前缀引用 */
  paintRefUrl?: (id: string, hostId: string | undefined) => string;
  /** 将裁剪资源 ID 解析为带实例前缀的 `url(#...)` 引用；省略时回退到无前缀引用 */
  clipRefUrl?: (id: string) => string;
  /** 按投影去重，登记使用该滤镜的局部图元 */
  shadowIdFor?: (shadow: CanonicalDropShadow, primitive: ShapePrimitive) => string;
  /** 单文档内按不可变路径指令数组引用缓存已序列化的 `d` 字符串（如复用的箭头 marker） */
  pathDCache?: Map<ReadonlyArray<PathCommand>, string>;
};

/** 单份 SVG 文档构建期引用恒定的稳态运行时桶，按 `env` / `state` / `store` 分桶，不含 L2 `context` */
export type SvgEmitRuntime = {
  /** 本次文档构建恒定的只读输出环境 */
  readonly env: SvgEmitEnv;
  /** 本次文档构建的过程装饰与收集状态 */
  readonly state?: SvgEmitState;
  /** 本次文档构建的资源登记与缓存仓库 */
  readonly store?: SvgEmitStore;
};

/** 独立调用 `buildPrimitive` 时的轻量可选配置 */
export type SvgPrimitiveBuildOptions = Partial<SvgEmitEnv> &
  Pick<SvgEmitState, 'decorate' | 'onTextFont'> &
  Pick<SvgEmitStore, 'paintRefUrl' | 'clipRefUrl' | 'shadowIdFor'>;

/** 单个图元在当前输出模式、动画开关与截帧设置下的有效动画状态快照 */
type ActiveAnimationState = Readonly<{
  /** 是否存在任意活跃或截帧描边类轨道 */
  hasStroke: boolean;
  /** 是否存在任意活跃或截帧 `fill` 轨道 */
  hasFill: boolean;
  /** 实时播放中需要保留基准值的属性集合 */
  liveProperties: ReadonlySet<AnimationProperty>;
}>;

/** 场景根部的初始只读 SVG 局部上下文 */
export const ROOT_SVG_EMIT_CONTEXT: SvgEmitContext = Object.freeze({
  hostId: undefined,
  isResourceContent: false,
  contextStroke: undefined,
});

/** 会影响描边可见性或几何的动画属性集合，用于保护描边附属属性不被静态裁剪 */
export const STROKE_ANIMATION_PROPERTIES: ReadonlySet<AnimationProperty> = new Set([
  AnimationProperty.Stroke,
  AnimationProperty.StrokeWidth,
  AnimationProperty.StrokeOpacity,
  AnimationProperty.PathDraw,
  AnimationProperty.DashOffset,
]);

/** CSS 级联关键字集合，出现于字体/样式声明时依赖祖先上下文，不能视为独立常量值 */
const CSS_WIDE_KEYWORDS: ReadonlySet<string> = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer']);

const EMPTY_ANIMATION_SET: ReadonlySet<AnimationProperty> = new Set();

const EMPTY_ANIMATION_STATE: ActiveAnimationState = Object.freeze({
  hasStroke: false,
  hasFill: false,
  liveProperties: EMPTY_ANIMATION_SET,
});

/** 判断字符串值是否为依赖祖先级联上下文的 CSS 关键字 */
// ⚡按关键字长度上限提前短路长字体族串，避免每文本做 trim/toLowerCase 分配
export const isCssWideKeyword = (value: string | number | undefined): boolean =>
  typeof value === 'string' && value.length <= 14 && CSS_WIDE_KEYWORDS.has(value.trim().toLowerCase());

/** 判断字体族值是否依赖祖先级联上下文或动态 CSS 变量回退，不能视为独立静态字体 */
export const isContextDependentFont = (value: string | undefined): boolean =>
  value === undefined || isCssWideKeyword(value) || hasCssVar(value);

/** 收集图元在当前输出模式、动画开关与截帧设置下实际生效的动画状态；无动画或禁用动画时零分配返回空单例 */
export const collectActiveAnimationState = (
  animations: ReadonlyArray<CanonicalAnimationTrack> | undefined,
  env: SvgEmitEnv,
): ActiveAnimationState => {
  if (!animations || animations.length === 0) return EMPTY_ANIMATION_STATE;

  const isSnapshot = env.snapshotAt !== undefined;
  const isLiveEnabled = !isSnapshot && env.animate;
  if (!isSnapshot && !isLiveEnabled) return EMPTY_ANIMATION_STATE;

  const isStatic = env.mode === SvgOutputMode.Static;
  let hasStroke = false;
  let hasFill = false;
  let liveProperties: Set<AnimationProperty> | undefined;

  for (const track of animations) {
    if ((isSnapshot || isStatic) && !isAutoplayTrigger(track)) continue;
    if (track.property === AnimationProperty.Fill) hasFill = true;
    if (STROKE_ANIMATION_PROPERTIES.has(track.property)) hasStroke = true;
    if (isLiveEnabled) {
      liveProperties ??= new Set();
      liveProperties.add(track.property);
    }
  }

  if (!hasStroke && !hasFill && liveProperties === undefined) return EMPTY_ANIMATION_STATE;
  return { hasStroke, hasFill, liveProperties: liveProperties ?? EMPTY_ANIMATION_SET };
};
