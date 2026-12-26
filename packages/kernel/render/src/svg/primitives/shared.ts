import type { CanonicalDropShadow, IRAnimationTrack, PaintValue, PathPrimitive, ScenePrimitive } from '@retikz/core';
import { AnimationProperty } from '@retikz/core';

import { isAutoplayTrigger } from '../../_animation';
import { SvgOutputMode } from '../_shared';
import type { SvgNode, SvgStyle } from '../_shared';

/** 几何形状图元联合（`rect` / `ellipse` / `path`） */
export type ShapePrimitive = Extract<ScenePrimitive, { type: 'rect' | 'ellipse' | 'path' }>;

/** 图元构建上下文，由文档容器注入共享资源引用、输出模式与动画装饰回调；未提供引用解析器时回退到无前缀 `url(#id)` */
export type SvgPrimitiveBuildContext = {
  /** SVG 输出模式，缺省为 `SvgOutputMode.Hydratable` */
  mode?: SvgOutputMode;
  /** 显式传入的根 `<svg>` 默认字体族（仅在 `static` 模式下用于省略匹配文本的 `font-family`） */
  defaultFontFamily?: string;
  /** 是否开启实时动画（缺省按 `true` 处理） */
  animate?: boolean;
  /** 静态截帧时刻（毫秒） */
  snapshotAt?: number;
  /** `static` 模式且未传 `defaultFontFamily` 时登记最终 `<text>` 节点字体分布与祖先依赖标记 */
  onTextFont?: (node: SvgNode, fontFamily: string | undefined, blocksAutoHoist: boolean) => void;
  /** 文档容器定位箭头后，复用普通图元绘制内容 */
  arrowContentFor?: (primitive: PathPrimitive) => Array<SvgNode>;
  /** 资源局部绘制上下文中最近路径的描边 */
  contextStroke?: PaintValue;
  /** 解析主树图元所属的宿主上下文 */
  forPrimitive?: (primitive: ScenePrimitive) => SvgPrimitiveBuildContext;
  /** 资源内容不将局部身份写入宿主 DOM 索引 */
  isResourceContent?: boolean;
  /** 资源使用处继承的播放宿主 */
  hostId?: string;
  /** 将填充资源 ID 解析为带实例前缀的 `url(#...)` 引用；省略时回退到无前缀引用 */
  paintRefUrl?: (id: string) => string;
  /** 将裁剪资源 ID 解析为带实例前缀的 `url(#...)` 引用；省略时回退到无前缀引用 */
  clipRefUrl?: (id: string) => string;
  /** 按投影去重，登记使用该滤镜的局部图元 */
  shadowIdFor?: (shadow: CanonicalDropShadow, primitive: ShapePrimitive) => string;
  /** 动画启用时为带动画轨道的图元附加样式类、交互数据或外层变换分组 */
  decorate?: (node: SvgNode, prim: ScenePrimitive) => SvgNode;
};

/** 单个图元在当前输出模式、动画开关与截帧设置下的有效动画状态快照 */
export type ActiveAnimationState = Readonly<{
  /** 是否存在任意活跃或截帧描边类轨道 */
  hasStroke: boolean;
  /** 是否存在任意活跃或截帧 `fill` 轨道 */
  hasFill: boolean;
  /** 实时播放中需要保留基准值的属性集合 */
  liveProperties: ReadonlySet<AnimationProperty>;
}>;

/** 会影响描边可见性或几何的动画属性集合，用于保护描边附属属性不被静态裁剪 */
export const STROKE_ANIMATION_PROPERTIES: ReadonlySet<AnimationProperty> = new Set([
  AnimationProperty.Stroke,
  AnimationProperty.StrokeWidth,
  AnimationProperty.StrokeOpacity,
  AnimationProperty.PathDraw,
  AnimationProperty.DashOffset,
]);

/** CSS 级联关键字集合，出现于字体/样式声明时依赖祖先上下文，不能视为独立常量值 */
export const CSS_WIDE_KEYWORDS: ReadonlySet<string> = new Set([
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
]);

const EMPTY_ANIMATION_SET: ReadonlySet<AnimationProperty> = new Set();

const EMPTY_ANIMATION_STATE: ActiveAnimationState = Object.freeze({
  hasStroke: false,
  hasFill: false,
  liveProperties: EMPTY_ANIMATION_SET,
});

/** 判断字符串值是否为依赖祖先级联上下文的 CSS 关键字 */
export const isCssWideKeyword = (value: string | number | undefined): boolean =>
  typeof value === 'string' && CSS_WIDE_KEYWORDS.has(value.trim().toLowerCase());

const CSS_VAR_PATTERN = /(?:^|[^A-Za-z0-9_-])var\(/i;

/** 判断字符串值是否包含动态 CSS 变量引用 `var(...)`（按 CSS 语法忽略 ASCII 大小写） */
export const hasCssVar = (value: string | number | undefined): boolean =>
  typeof value === 'string' && CSS_VAR_PATTERN.test(value);

/** 判断字体族值是否依赖祖先级联上下文或动态 CSS 变量回退，不能视为独立静态字体 */
export const isContextDependentFont = (value: string | undefined): boolean =>
  value === undefined || isCssWideKeyword(value) || hasCssVar(value);

/** 仅在存在内联样式时为 SVG 节点附加 `style` 字段 */
export const withStyle = (node: SvgNode, style: SvgStyle | undefined): SvgNode => (style ? { ...node, style } : node);

/** 收集图元在当前输出模式、动画开关与截帧设置下实际生效的动画状态；无动画或禁用动画时零分配返回空单例 */
export const collectActiveAnimationState = (
  animations: ReadonlyArray<IRAnimationTrack> | undefined,
  context: SvgPrimitiveBuildContext,
): ActiveAnimationState => {
  if (!animations || animations.length === 0) return EMPTY_ANIMATION_STATE;

  const isSnapshot = context.snapshotAt !== undefined;
  const isLiveEnabled = !isSnapshot && context.animate !== false;
  if (!isSnapshot && !isLiveEnabled) return EMPTY_ANIMATION_STATE;

  const isStatic = context.mode === SvgOutputMode.Static;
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
