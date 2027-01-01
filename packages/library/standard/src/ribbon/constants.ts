import type { ValueOf } from '@retikz/foundation';

/** Standard 流带复合组件的注册标识 */
export const StandardRibbonType = {
  /** 独立的流带轮廓与附着标签 */
  Ribbon: 'ribbon',
} as const;

export type StandardRibbonType = ValueOf<typeof StandardRibbonType>;

/** 流带中心线的默认连接方式 */
export const RibbonCurve = {
  /** 直线连接，端面只改变截口 */
  Line: 'line',
  /** 沿两端切线平滑过渡 */
  SCurve: 's-curve',
  /** 平滑穿过连续关键点 */
  Smooth: 'smooth',
  /** 向共同焦点收敛的和弦曲线 */
  Chord: 'chord',
} as const;

export type RibbonCurve = ValueOf<typeof RibbonCurve>;

/** 指向当前关键点的单段连接方式 */
export const RibbonSegmentCurve = {
  ...RibbonCurve,
  /** 沿圆弧绕行 */
  Arc: 'arc',
} as const;

export type RibbonSegmentCurve = ValueOf<typeof RibbonSegmentCurve>;

/** 带宽的展开方向 */
export const RibbonCrossSection = {
  /** 沿中心线的局部法向展开 */
  Normal: 'normal',
  /** 沿首尾端面轴的插值方向展开 */
  Section: 'section',
} as const;

export type RibbonCrossSection = ValueOf<typeof RibbonCrossSection>;

/** 相对前进方向的带宽分配 */
export const RibbonAlignment = {
  /** 中心线两侧均分 */
  Center: 'center',
  /** 向左侧展开 */
  Left: 'left',
  /** 向右侧展开 */
  Right: 'right',
} as const;

export type RibbonAlignment = ValueOf<typeof RibbonAlignment>;

/** 相邻宽度控制点之间的插值方式 */
export const RibbonWidthInterpolation = {
  /** 按弧长线性变化 */
  Linear: 'linear',
  /** 以三次平滑阶跃过渡 */
  Smooth: 'smooth',
  /** 保持前一宽度直至下一控制点 */
  Step: 'step',
} as const;

export type RibbonWidthInterpolation = ValueOf<typeof RibbonWidthInterpolation>;

/** 流带端面轮廓类型 */
export const RibbonCapKind = {
  /** 平直截口 */
  Flat: 'flat',
  /** 矩形外延 */
  Square: 'square',
  /** 半圆外延 */
  Round: 'round',
  /** 由圆心、拱高或半径确定的圆弧 */
  Arc: 'arc',
  /** 带翼箭头 */
  Arrow: 'arrow',
  /** 向带内凹入的折角 */
  Chevron: 'chevron',
} as const;

export type RibbonCapKind = ValueOf<typeof RibbonCapKind>;

/** 圆心型断面引导流带的一侧 */
export const RibbonArcSide = {
  /** 朝向圆心 */
  Inner: 'inner',
  /** 背离圆心 */
  Outer: 'outer',
} as const;

export type RibbonArcSide = ValueOf<typeof RibbonArcSide>;

/** 半径型断面的弯曲方向 */
export const RibbonArcBend = {
  /** 向带外凸出 */
  Outward: 'outward',
  /** 向带内凹入 */
  Inward: 'inward',
} as const;

export type RibbonArcBend = ValueOf<typeof RibbonArcBend>;

/** 连接两接点的圆弧选择 */
export const RibbonArcSweep = {
  /** 取劣弧 */
  Short: 'short',
  /** 取优弧 */
  Long: 'long',
} as const;

export type RibbonArcSweep = ValueOf<typeof RibbonArcSweep>;

/** 箭头尖端相对端点的位置 */
export const RibbonArrowTip = {
  /** 内缩箭身使尖端落在端点 */
  Align: 'align',
  /** 从端点向外延伸箭头 */
  Extend: 'extend',
} as const;

export type RibbonArrowTip = ValueOf<typeof RibbonArrowTip>;

/** 流带的描边范围 */
export const RibbonStrokeSides = {
  /** 描绘闭合轮廓 */
  All: 'all',
  /** 只描绘两条开放侧边 */
  Edges: 'edges',
  /** 只描绘首尾两端帽 */
  Caps: 'caps',
} as const;

export type RibbonStrokeSides = ValueOf<typeof RibbonStrokeSides>;

/** 标签相对流带的位置 */
export const RibbonLabelPlacement = {
  /** 置于带内 */
  Inside: 'inside',
  /** 置于带外 */
  Outside: 'outside',
} as const;

export type RibbonLabelPlacement = ValueOf<typeof RibbonLabelPlacement>;

/** 沿带外侧标签相对前进方向的一侧 */
export const RibbonLabelSide = {
  /** 流向左侧 */
  Left: 'left',
  /** 流向右侧 */
  Right: 'right',
} as const;

export type RibbonLabelSide = ValueOf<typeof RibbonLabelSide>;

/** 标签随流带旋转的方式 */
export const RibbonLabelRotate = {
  /** 保持水平 */
  None: 'none',
  /** 沿局部切线旋转 */
  Tangent: 'tangent',
  /** 沿径向旋转 */
  Radial: 'radial',
} as const;

export type RibbonLabelRotate = ValueOf<typeof RibbonLabelRotate>;
