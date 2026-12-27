import type { PathLineCap, PathLineJoin } from '@retikz/core';
import type { ValueOf } from '@retikz/foundation';
import type { PropertiesHyphen, SvgPropertiesHyphen } from 'csstype';

/** SVG 描述树与字符串的输出模式 */
export const SvgOutputMode = {
  /** 保留与客户端渲染器 1:1 对齐的 DOM 拓扑、水合挂点、交互能力与宿主样式隔离，适用于 SSR 水合与增量对账 */
  Hydratable: 'hydratable',
  /** 面向离线独立 SVG 文件输出，补齐 xmlns、省略继承默认值与无视觉描边、移除水合与运行时交互挂点、拍平分组、等价提升主字体并复用重复路径 */
  Static: 'static',
} as const;

/** SVG 描述树与字符串的输出模式取值 */
export type SvgOutputMode = ValueOf<typeof SvgOutputMode>;

/**
 * SVG 结构与几何属性映射表
 * @description 属性名均采用原生 SVG 规范拼写（含 `viewBox`、`patternUnits`、`data-*` 等）
 */
export type SvgStructuralAttrs = {
  /** 元素标识符，供裁剪路径、填充资源与滤镜等通过 `url(#id)` 引用 */
  id?: string;
  /** 独立 SVG 文档根元素的 XML 命名空间声明（静态字符串导出时写入） */
  xmlns?: string;
  /** CSS 类名，用于挂载自动播放动画样式 */
  class?: string;
  /** 归一化路径长度，用于按 0 到 1 的比例控制路径描边动画 */
  pathLength?: number | string;
  /** 元素的横向位置，按对应 SVG 元素的坐标语义解释 */
  x?: number | string;
  /** 元素的纵向位置，按对应 SVG 元素的坐标语义解释 */
  y?: number | string;
  /** 元素或资源视口的宽度 */
  width?: number | string;
  /** 元素或资源视口的高度 */
  height?: number | string;
  /** 圆、椭圆或径向渐变中心的横坐标 */
  cx?: number | string;
  /** 圆、椭圆或径向渐变中心的纵坐标 */
  cy?: number | string;
  /** 圆或径向渐变的半径 */
  r?: number | string;
  /** 椭圆的横向半径或矩形的横向圆角半径 */
  rx?: number | string;
  /** 椭圆的纵向半径或矩形的纵向圆角半径 */
  ry?: number | string;
  /** 文本相对纵向位移或滤镜的纵向偏移 */
  dy?: number | string;
  /** 序列化的 SVG 路径命令字符串 */
  d?: string;
  /** 多边形顶点的 SVG 坐标列表字符串 */
  points?: string;
  /** 作用于元素及其内容的 SVG 变换序列 */
  transform?: string;
  /** 按 x、y、宽、高顺序描述的局部可见坐标范围 */
  viewBox?: string;
  /** 视框映射到视口时的对齐与宽高比策略 */
  preserveAspectRatio?: string;
  /** 内容超出元素视口时的显示或裁剪方式 */
  overflow?: string;
  /** 图片或其它 SVG 引用资源的地址 */
  href?: string;
  /** 渐变色标在渐变轴上的位置，可用数值或百分比 */
  offset?: number | string;
  /** 线段或线性渐变起点的横坐标 */
  x1?: number | string;
  /** 线段或线性渐变起点的纵坐标 */
  y1?: number | string;
  /** 线段或线性渐变终点的横坐标 */
  x2?: number | string;
  /** 线段或线性渐变终点的纵坐标 */
  y2?: number | string;
  /** 渐变坐标采用对象包围盒还是用户坐标系 */
  gradientUnits?: string;
  /** 额外作用于渐变坐标系的变换 */
  gradientTransform?: string;
  /** 图案平铺位置与尺寸采用的坐标系 */
  patternUnits?: string;
  /** 图案单元内部几何采用的坐标系 */
  patternContentUnits?: string;
  /** 额外作用于图案坐标系的变换 */
  patternTransform?: string;
  /** 滤镜作用区域采用的坐标系 */
  filterUnits?: string;
  /** 文本相对横向位移或滤镜的横向偏移 */
  dx?: number | string;
  /** 滤镜高斯模糊的标准差 */
  stdDeviation?: number | string;
  /** 自定义数据属性，用于承载水合挂点与图元标识 */
  [k: `data-${string}`]: string | number | undefined;
};

/**
 * SVG 呈现属性映射表
 * @description 属性名采用连字符形式的原生 SVG 呈现属性拼写，数值类属性同时接受数字与长度字符串
 */
export type SvgPresentationAttrs = {
  /** 填充颜色、资源引用或 none */
  fill?: string;
  /** 描边颜色、资源引用或 none */
  stroke?: string;
  /** 元素及其内容整体的不透明度 */
  opacity?: number | string;
  /** 仅作用于填充区域的不透明度 */
  'fill-opacity'?: number | string;
  /** 路径内部区域采用非零环绕或奇偶规则判定 */
  'fill-rule'?: 'nonzero' | 'evenodd';
  /** 裁剪路径内部区域采用的填充判定规则 */
  'clip-rule'?: 'nonzero' | 'evenodd';
  /** 仅作用于描边的不透明度 */
  'stroke-opacity'?: number | string;
  /** 描边宽度，可使用 SVG 长度表达式 */
  'stroke-width'?: number | string;
  /** 描边的实线段与间隔长度序列 */
  'stroke-dasharray'?: number | string;
  /** 虚线序列相对路径起点的相位偏移 */
  'stroke-dashoffset'?: number | string;
  /** 开放路径端点的线帽形状 */
  'stroke-linecap'?: PathLineCap;
  /** 相邻路径段拐角处的描边连接形状 */
  'stroke-linejoin'?: PathLineJoin;
  /** 元素是否参与指针命中 */
  'pointer-events'?: string;
  /** 元素及其后代是否从无障碍树中隐藏 */
  'aria-hidden'?: 'true' | 'false';
  /** 文本字号，可使用 SVG 长度表达式 */
  'font-size'?: number | string;
  /** 文本字体族或按优先级排列的字体族列表 */
  'font-family'?: string;
  /** 文本字重关键字或数值 */
  'font-weight'?: number | string;
  /** 文本的正常、斜体或倾斜字形 */
  'font-style'?: string;
  /** 文本起点、中点或终点与定位坐标的对齐方式 */
  'text-anchor'?: 'start' | 'middle' | 'end';
  /** 用于文本纵向对齐的主基线 */
  'dominant-baseline'?: string;
  /** 渐变色标的颜色 */
  'stop-color'?: string;
  /** 渐变色标的不透明度 */
  'stop-opacity'?: number | string;
  /** 应用到当前元素的裁剪路径资源引用 */
  'clip-path'?: string;
  /** 应用到当前元素的滤镜资源引用（如 `url(#...)`） */
  filter?: string;
  /** 投影滤镜的阴影颜色 */
  'flood-color'?: string;
  /** 投影滤镜的阴影不透明度 */
  'flood-opacity'?: number | string;
};

/** SVG 节点的完整属性表，合并结构几何属性与呈现属性 */
export type SvgAttrs = SvgStructuralAttrs & SvgPresentationAttrs;

/**
 * SVG 节点的内联样式表
 * @description 键名采用连字符形式的 CSS 拼写，用于承载含 `var(...)` 的颜色值或混合模式等内联样式
 */
export type SvgStyle = PropertiesHyphen & Partial<SvgPropertiesHyphen>;

/** SVG 描述树支持的标签名称联合 */
export type SvgTag =
  | 'svg'
  | 'defs'
  | 'style'
  | 'g'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'circle'
  | 'path'
  | 'use'
  | 'text'
  | 'tspan'
  | 'polygon'
  | 'clipPath'
  | 'linearGradient'
  | 'radialGradient'
  | 'pattern'
  | 'image'
  | 'stop'
  | 'filter'
  | 'feDropShadow';

/**
 * 与前端框架无关的 SVG 描述节点
 * @description 属性键采用原生 SVG 规范拼写，便于直接序列化为 SVG 字符串或由各类宿主适配器渲染为 DOM 节点
 */
export type SvgNode = {
  /** SVG 元素标签名 */
  tag: SvgTag;
  /** 元素属性表，键名为原生 SVG 属性拼写 */
  attrs: SvgAttrs;
  /** 内联样式表，用于承载含 `var(...)` 的颜色或混合模式等样式 */
  style?: SvgStyle;
  /** 子节点列表，字符串成员表示文本内容 */
  children?: Array<SvgNode | string>;
};
