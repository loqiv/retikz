import type { ValueOf } from '@retikz/foundation';

/** plot 基础 namespace */
export const PLOT_NAMESPACE = 'plot' as const;

/** plot namespace 内的 composite 类型关键字 */
export const PlotType = {
  /** 顶层 grammar-of-graphics spec 节点 */
  Plot: 'plot',
} as const;

/** 分面空面板生成策略 */
export const FacetEmptyPolicy = {
  /** 只生成至少包含一行数据的面板 */
  Drop: 'drop',
  /** 生成所有 row x column 面板组合 */
  Show: 'show',
} as const;

/** 坐标组合中的比例尺解析模式 */
export const CompositionScaleResolve = {
  /** 匹配的坐标视图复用同一个比例尺身份和定义域 */
  Shared: 'shared',
  /** 每个坐标视图使用自己的局部数据定义域 */
  Independent: 'independent',
} as const;

/** 坐标组合中的坐标轴输出模式 */
export const CompositionAxisResolve = {
  /** 在坐标轴绑定的坐标视图上绘制 */
  Local: 'local',
  /** 在可收敛的组合结构中只绘制外侧轴 */
  Outer: 'outer',
  /** 不输出该角色的坐标轴 */
  None: 'none',
} as const;

/** 坐标组合中的网格投放模式 */
export const CompositionGridResolve = {
  /** 只把网格线投放到坐标轴绑定的坐标视图 */
  Local: 'local',
  /** 把网格线投放到组合结构选中的所有坐标视图 */
  All: 'all',
  /** 不为该角色做默认网格投放 */
  None: 'none',
} as const;

/** 坐标视图在组合结构中的放置方式 */
export const CoordinateViewPlacementKind = {
  /** 占据根 plot area */
  Root: 'root',
  /** 占据 arrangement 的命名 slot */
  Slot: 'slot',
  /** 叠加到另一个坐标视图 */
  Overlay: 'overlay',
} as const;

/** 坐标组合结构类型 */
export const CoordinateArrangementKind = {
  /** 数据驱动的分面面板 */
  Facet: 'facet',
  /** 共享坐标的轨道组合 */
  Tracks: 'tracks',
} as const;

/** 轨道组合结构的 frame 共享模式 */
export const ScaffoldFrameMode = {
  /** 共享基础组合结构 frame 和 bounding box */
  Shared: 'shared',
  /** 复用轨道组合结构注册表，但每个轨道独立解析 frame */
  Independent: 'independent',
} as const;

/** Plot 语义图层的默认 core zIndex（仅表达跨层默认堆叠） */
export const PlotLayerZIndex = {
  /** Plot 背景层，位于所有可视内容下方 */
  Background: -1000,
  /** 坐标网格层，位于背景之上、数据图元之下 */
  Grid: -300,
  /** 数据图元层，作为 Plot 内容的默认堆叠基线 */
  Mark: 0,
  /** 坐标轴层，用于轴线、刻度及其标签 */
  Axis: 200,
  /** 分面标签层，用于各分面区域的标题或标识 */
  FacetLabel: 300,
  /** 图例层，位于其它绘图内容之上 */
  Legend: 500,
} as const;

/** plot composite 类型 */
export type PlotType = ValueOf<typeof PlotType>;

/** 分面空面板生成策略取值 */
export type FacetEmptyPolicy = ValueOf<typeof FacetEmptyPolicy>;

/** 坐标组合中的比例尺解析模式取值 */
export type CompositionScaleResolve = ValueOf<typeof CompositionScaleResolve>;

/** 坐标组合中的坐标轴输出模式取值 */
export type CompositionAxisResolve = ValueOf<typeof CompositionAxisResolve>;

/** 坐标组合中的网格投放模式取值 */
export type CompositionGridResolve = ValueOf<typeof CompositionGridResolve>;

/** 坐标视图放置方式取值 */
export type CoordinateViewPlacementKind = ValueOf<typeof CoordinateViewPlacementKind>;

/** 坐标组合结构类型取值 */
export type CoordinateArrangementKind = ValueOf<typeof CoordinateArrangementKind>;

/** 轨道组合结构的 frame 共享模式取值 */
export type ScaffoldFrameMode = ValueOf<typeof ScaffoldFrameMode>;

/** Plot 语义图层默认堆叠次序取值 */
export type PlotLayerZIndex = ValueOf<typeof PlotLayerZIndex>;
