import type { ValueOf } from '@retikz/foundation';

/** 坐标轴放置方式常量 */
export const AxisPlacementKind = {
  /** 放置在坐标系原生边上 */
  Edge: 'edge',
  // TODO: 扩展至极坐标与自定义多维坐标系原点及曲线交点避让
  /** 穿过另一维度的指定数据值（当前仅笛卡尔 2D 支持） */
  Origin: 'origin',
} as const;

/** 坐标轴放置方式取值 */
export type AxisPlacementKind = ValueOf<typeof AxisPlacementKind>;

// TODO: 审查多视图/分面/轨道网格投放范围与目标选择器契约
/** 坐标轴网格投放模式 */
export const AxisGridApplyTo = {
  /** 只投放到坐标轴绑定的坐标视图 */
  Local: 'local',
  /** 投放到组合结构选中的所有坐标视图 */
  All: 'all',
  /** 不为该坐标轴投放网格 */
  None: 'none',
  /** 只投放到选择器命中的坐标视图、分面面板或轨道 */
  Selected: 'selected',
} as const;

/** 坐标轴网格投放模式取值 */
export type AxisGridApplyTo = ValueOf<typeof AxisGridApplyTo>;

// TODO: 详细设计刻度密度与抽样策略契约
/** 刻度可见密度策略常量 */
export const AxisTickDensityKind = {
  /** 保留全部候选刻度 */
  All: 'all',
  /** 对候选刻度执行确定性抽样 */
  Sample: 'sample',
} as const;

/** 刻度可见密度策略取值 */
export type AxisTickDensityKind = ValueOf<typeof AxisTickDensityKind>;

/** 刻度标记形态常量 */
export const AxisTickMarkKind = {
  /** 短线刻度标记 */
  Line: 'line',
  /** Core Node 形状刻度标记 */
  Shape: 'shape',
} as const;

/** 刻度标记形态取值 */
export type AxisTickMarkKind = ValueOf<typeof AxisTickMarkKind>;

/** 形状刻度标记方向策略常量 */
export const AxisTickShapeOrientation = {
  /** 沿刻度外法线方向 */
  Outward: 'outward',
  /** 沿刻度内法线方向 */
  Inward: 'inward',
  /** 沿轴线切向 */
  Axis: 'axis',
  /** 使用显式 `rotate` 角度或 `0` */
  Fixed: 'fixed',
} as const;

/** 形状刻度标记方向策略取值 */
export type AxisTickShapeOrientation = ValueOf<typeof AxisTickShapeOrientation>;

/** 刻度标签避让策略类型常量 */
export const AxisTickLabelAvoidKind = {
  /** 按候选旋转角自动旋转避让 */
  Rotate: 'rotate',
  /** 沿轴外法向错行排布 */
  Stagger: 'stagger',
  /** 按可用槽宽截断并显示省略号 */
  Ellipsis: 'ellipsis',
  /** 按可用槽宽自动折行 */
  Wrap: 'wrap',
  /** 按重叠判据确定性隐藏部分标签 */
  Hide: 'hide',
} as const;

/** 刻度标签避让策略类型取值 */
export type AxisTickLabelAvoidKind = ValueOf<typeof AxisTickLabelAvoidKind>;

/** 刻度标签重叠隐藏策略常量 */
export const AxisTickLabelHideStrategy = {
  /** 顺序扫描，保留不与上一个可见标签重叠的标签 */
  Greedy: 'greedy',
  /** 按等间隔步长隔项隐藏，重叠时逐步扩大步长 */
  Parity: 'parity',
} as const;

/** 刻度标签重叠隐藏策略取值 */
export type AxisTickLabelHideStrategy = ValueOf<typeof AxisTickLabelHideStrategy>;

/** 刻度标签超出轴范围时的处理策略常量 */
export const AxisTickLabelOverflow = {
  /** 允许超出轴范围 */
  Allow: 'allow',
  /** 超出容忍范围时隐藏 */
  Hide: 'hide',
  /** 将首尾附近的标签推回轴范围内 */
  Flush: 'flush',
} as const;

/** 刻度标签越界处理策略取值 */
export type AxisTickLabelOverflow = ValueOf<typeof AxisTickLabelOverflow>;

/** 坐标轴刻度标签旋转策略常量 */
export const AxisTickLabelOrientation = {
  /** 保持屏幕水平（`0°`） */
  Horizontal: 'horizontal',
  /** 保持屏幕垂直、自下而上（`-90°`） */
  Vertical: 'vertical',
  /** 沿当前位置轴线切向显示 */
  Axis: 'axis',
} as const;

/** 坐标轴刻度标签旋转策略取值 */
export type AxisTickLabelOrientation = ValueOf<typeof AxisTickLabelOrientation>;

/** 坐标轴标题旋转策略常量 */
export const AxisTitleOrientation = {
  /** 使用坐标系和轴位置推导的默认旋转 */
  Auto: 'auto',
  /** 强制标题保持屏幕水平（`0°`） */
  Horizontal: 'horizontal',
  /** 强制标题保持屏幕垂直、自下而上（`-90°`） */
  Vertical: 'vertical',
  /** 标题沿轴线切向显示 */
  Axis: 'axis',
} as const;

/** 坐标轴标题旋转策略取值 */
export type AxisTitleOrientation = ValueOf<typeof AxisTitleOrientation>;
