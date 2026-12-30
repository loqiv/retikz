import type { JsonObject } from '@retikz/foundation';

import type {
  BlendMode,
  IRAnimationTrack,
  IRElementAnimationTrack,
  IRSceneAnimationTrack,
  PathLineCap,
  PathLineJoin,
  StrokeDashPattern,
} from '../../schemas';
import type { PaintValue } from './paint';

type MaterializeAnimationTrack<TTrack extends IRAnimationTrack> = TTrack extends { property: 'fill' | 'stroke' }
  ? Omit<TTrack, 'keyframes'> & { keyframes: Array<Omit<TTrack['keyframes'][number], 'value'> & { value: string }> }
  : TTrack extends { property: 'strokeWidth' }
    ? Omit<TTrack, 'keyframes'> & { keyframes: Array<Omit<TTrack['keyframes'][number], 'value'> & { value: number }> }
    : TTrack;

/** 已物化颜色与线宽 Token 的元素级动画轨道 */
export type CanonicalElementAnimationTrack = MaterializeAnimationTrack<IRElementAnimationTrack>;

/** 已物化的场景根级镜头动画轨道 */
export type CanonicalSceneAnimationTrack = MaterializeAnimationTrack<IRSceneAnimationTrack>;

/** 已物化全部 `$token` 引用的场景动画轨道（供渲染器直接消费，不再含 `$color.*` / `$stroke.*`） */
export type CanonicalAnimationTrack = MaterializeAnimationTrack<IRAnimationTrack>;

/** 已物化的单个动画关键帧值 */
export type CanonicalKeyframeValue = CanonicalAnimationTrack['keyframes'][number]['value'];

/** 解析后的投影对象（主题投影 Token 已展开，offset 与 color 均已补齐） */
export type CanonicalDropShadow = {
  /** 水平投影偏移量（user units） */
  offsetX: number;
  /** 垂直投影偏移量（user units） */
  offsetY: number;
  /** 投影高斯模糊半径（user units）；省略时为 `0` */
  blur?: number;
  /** 解析后的投影 CSS 颜色值 */
  color: string;
  /** 投影独立不透明度，范围 `[0, 1]` */
  opacity?: number;
};

/** 图元标识、元数据、动画与命中属性 */
export type ScenePrimitiveBase = {
  /** 绘制此子树，但在布局测量中忽略它 */
  paintOnly?: true;
  /** 禁用该图元及其子树的指针命中；省略时保持正常命中 */
  pointerEvents?: 'none';
  /** 稳定的图元标识，编译时从 IR 元素的 `id` 复制，供渲染器输出命中标识 */
  id?: string;
  /** 当前元素自身的语义标签，按首次出现顺序去重，不写入 DOM class */
  classes?: ReadonlyArray<string>;
  /** 透传的业务元数据，编译时从 IR 元素的 `meta` 原样保留，供交互层或工具链读取，渲染器不写入 DOM */
  meta?: JsonObject;
  /** 声明式动画轨道列表，编译时从 IR 元素的 `animations` 解析并物化 Token 后保留；不支持播放的渲染器按最终静态态渲染并发出警告 */
  animations?: Array<CanonicalAnimationTrack>;
};

/** 图元填充样式 */
export type ScenePrimitiveFill = {
  /** 填充绘制值（纯色、场景绘制资源引用或继承宿主描边）；省略表示不填充 */
  fill?: PaintValue;
};

/** 图元描边样式 */
export type ScenePrimitiveStroke = {
  /** 描边绘制值（纯色、场景绘制资源引用或继承宿主描边） */
  stroke?: PaintValue;
  /** 描边宽度 */
  strokeWidth?: number;
  /** 描边虚线模式 */
  dashPattern?: StrokeDashPattern;
  /** 描边虚线起始偏移 */
  dashOffset?: number;
  /**
   * 描边端帽形状
   * @default 'butt'
   */
  lineCap?: PathLineCap;
  /**
   * 描边拐角连接形状
   * @default 'miter'
   */
  lineJoin?: PathLineJoin;
};

/** 图元投影与混合效果 */
export type ScenePrimitiveEffects = {
  /** 已解析的投影配置（主题投影 Token 已展开）；省略表示无投影 */
  shadow?: CanonicalDropShadow;
  /**
   * 混合模式；省略或 `'normal'` 等价于普通 source-over 混合
   * @default 'normal'
   */
  blendMode?: BlendMode;
};

/** 图元整体、填充与描边的透明度 */
export type ScenePrimitiveOpacity = {
  /**
   * 整体不透明度，范围 `[0, 1]`
   * @default 1
   */
  opacity?: number;
  /**
   * 填充不透明度，范围 `[0, 1]`
   * @default 1
   */
  fillOpacity?: number;
  /**
   * 描边不透明度，范围 `[0, 1]`
   * @default 1
   */
  strokeOpacity?: number;
};
