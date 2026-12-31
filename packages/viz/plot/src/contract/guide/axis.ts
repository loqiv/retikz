import type {
  IRPathArrow,
  IRTextBlock,
  NodeTextAlign,
  PathCommand,
  TextBlockMeasurer,
  TextBlockMetrics,
} from '@retikz/core';
import type { NumericRange, Position, Vector2 } from '@retikz/math';

import type { IRPlotAxisGuide, IRPlotGuideTextStyle } from '../../schemas';
import type { DimensionRole } from '../../shared';
import type { MappedRoleValue, TickSet } from '../scale';

/** 单条坐标轴经 `resolve` 层预解析后的候选与可见刻度描述符 */
export type CoordinateAxisDescriptor = Readonly<{
  /** 当前坐标轴引导配置 */
  guide: IRPlotAxisGuide;
  /** 经显式刻度、区间居中刻度或比例尺刻度解析得到的完整候选刻度集（未经 density 抽样） */
  candidateTicks: TickSet;
  /** 按 `guide.ticks.density` 抽样后的可见刻度集 */
  visibleTicks: TickSet;
}>;

/** 坐标轴基线布局 */
export type AxisBaselineLayout = Readonly<{
  /** 轴基线二维几何路径命令（复用 Core `PathCommand` 纯几何原语） */
  commands: ReadonlyArray<PathCommand>;
  /** 可选端点箭头样式（复用 Core `IRPathArrow` 值原子；仅支持箭头的坐标系产出） */
  arrow?: IRPathArrow;
}>;

/** 单个形状刻度标记的几何位姿 */
export type AxisTickShapePlacement = Readonly<{
  /** 刻度基点屏幕坐标 */
  point: Position;
  /** 沿坐标轴方向的屏幕单位切向量 */
  tangent: Readonly<Vector2>;
  /** 指向刻度外侧的屏幕单位法向量 */
  normal: Readonly<Vector2>;
}>;

/** 单个已排布的坐标轴文本项（供刻度标签与轴标题共享，同时服务溢出收敛与下沉） */
export type AxisTextLayout = Readonly<{
  /** 文本内容（复用 Core `IRTextBlock` 值原子） */
  text: IRTextBlock;
  /** 文本块中心屏幕坐标（与 Core 节点默认居中定位一致） */
  position: Position;
  /** 未旋转文本块逻辑尺寸（复用 Core `TextBlockMetrics`；由布局阶段测定，供溢出收敛直接复用） */
  size: TextBlockMetrics;
  /** 顺时针旋转角度（度）；省略表示 `0°` */
  rotate?: number;
  /** 文本块内水平对齐方式（复用 Core `NodeTextAlign` 值原子）；省略按 `'middle'` 处理 */
  textAlign?: NodeTextAlign;
  /** 可选样式覆写（不含 `textAlign`，对齐统一由顶层 `textAlign` 表达；`textOverflow: null` 用于清除 Plot 层默认溢出策略）；省略时由下沉阶段从对应 `IRPlotAxisGuide` 部件继承 */
  style?: Omit<IRPlotGuideTextStyle, 'textAlign' | 'textOverflow'> & {
    textOverflow?: IRPlotGuideTextStyle['textOverflow'] | null;
  };
}>;

/** 单条坐标轴的纯领域几何布局结果（不含 Core Scope/Node/Path 与溯源字段） */
export type CoordinateAxisLayout = Readonly<{
  /** 坐标轴基线布局；关闭基线或无基线时省略 */
  baseline?: AxisBaselineLayout;
  /** 线段刻度集合（每项为 `[起点, 终点]` 屏幕坐标） */
  tickLines?: ReadonlyArray<readonly [Position, Position]>;
  /** 形状刻度位姿集合（由下沉阶段按 `guide.ticks.mark` 实例化） */
  tickShapes?: ReadonlyArray<AxisTickShapePlacement>;
  /** 已完成旋转、避让与边界处理的刻度标签布局列表 */
  tickLabels: ReadonlyArray<AxisTextLayout>;
  /** 已定位的坐标轴标题布局；未声明标题时省略 */
  title?: AxisTextLayout;
}>;

/** 坐标轴几何布局上下文（不含溯源等下沉期字段；逐轴刻度与逻辑跨度已由 `resolve` 层预解析） */
export type CoordinateAxisLayoutContext = Readonly<{
  /** 已预解析候选与可见刻度的待布局坐标轴列表 */
  axes: ReadonlyArray<CoordinateAxisDescriptor>;
  /** 坐标系在应用 `roleRangeOverrides` 前各角色的有效逻辑跨度（已含 `reverse` 方向） */
  logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>;
  /** 引导标签与标题使用的基础字号 */
  fontSize: number;
  /** 坐标轴标题与刻度标签之间的固定间距 */
  labelGap?: number;
  /** Core 文本块逻辑尺寸测量器 */
  textMeasurer: TextBlockMeasurer;
  /**
   * 可选的角色视觉跨度范围覆盖
   * @description 显式给出的角色以该范围决定轴线跨度，未列角色或省略整个对象时沿用 `logicalRanges`；刻度位置仍由当前映射比例尺决定
   */
  roleRanges?: Partial<Record<DimensionRole, NumericRange>>;
}>;

/** 单轴投影所需的刻度输入与逻辑、视觉跨度 */
export type CoordinateAxisProjectionContext = Pick<CoordinateAxisLayoutContext, 'logicalRanges' | 'roleRanges'> &
  Readonly<{
    /** 当前轴的配置、候选刻度与可见刻度 */
    axis: CoordinateAxisDescriptor;
  }>;

/** 轴上采样点的屏幕位置与局部单位方向 */
export type AxisPointFrame = Readonly<{
  /** 轴基点 */
  point: Position;
  /** 沿轴值递增方向的切向，用于标题锚点与切向偏移 */
  tangent: Readonly<Vector2>;
  /** 文字旋转使用的正立切向，省略时使用 tangent */
  uprightTangent?: Readonly<Vector2>;
  /** 形状刻度使用的切向，省略时使用 tangent */
  tickShapeTangent?: Readonly<Vector2>;
  /** 指向刻度、标签与标题的外法向 */
  normal: Readonly<Vector2>;
}>;

/** 单个刻度标签在初始定位、候选旋转、重测与错行阶段的纯定位输入 */
export type AxisTickLabelPlacementContext = Readonly<{
  /** 刻度所在的局部坐标帧 */
  frame: AxisPointFrame;
  /** 本次放置/试算使用的未旋转文本块逻辑尺寸（`ellipsis` / `wrap` 重测后更新） */
  size: TextBlockMetrics;
  /** 本次放置/试算使用的顺时针旋转角（度），未旋转时为 `0` */
  rotate: number;
  /** 刻度沿法向占用的长度 */
  tickLength: number;
  /** 刻度末端到标签的法向间距（错行阶段包含当前层的额外法向偏移） */
  tickLabelGap: number;
}>;

/** 单个刻度标签的位置与默认对齐 */
export type AxisTickLabelPlacement = Readonly<{
  /** 标签中心的屏幕坐标 */
  position: Position;
  /** 未显式指定文字对齐时使用的水平对齐 */
  textAlign?: NodeTextAlign;
}>;

type AxisGeometryBase = Readonly<{
  /** 轴基线路径，`null` 仅省略基线 */
  baseline: ReadonlyArray<PathCommand> | null;
  /** 按比例尺映射值采样，返回 `null` 跳过该刻度 */
  sampleAt: (mappedValue: MappedRoleValue) => AxisPointFrame | null;
  /** 按轴跨度比例（`0` 到 `1`）采样，返回 `null` 跳过标题 */
  sampleAtRatio: (ratio: number) => AxisPointFrame | null;
  /** 无副作用幂等放置回调；在初始定位、候选角试算、重测与错行时均可重复调用，省略时按近轴端点公式放置 */
  placeTickLabel?: (context: AxisTickLabelPlacementContext) => AxisTickLabelPlacement;
  /** 是否应用引导配置中的轴交点刻度与标签策略 */
  allowCrossing?: boolean;
  /** 标题未指定旋转或方向时使用的角度（度） */
  titleFallbackRotation?: number;
}>;

/** 单轴投影结果（三态拓扑互斥联合），刻度、标签与标题由共享布局按采样帧生成 */
export type AxisGeometry = AxisGeometryBase &
  (
    | Readonly<{
        /** 闭合轴（如完整极坐标角轴与周期性闭环自定义轴）；不可带端点，不执行直线 `bounds` */
        closed: true;
        straight?: never;
        endpoints?: never;
      }>
    | Readonly<{
        /** 开放直线轴；必须提供负端与正端，支持切向 `bounds` 与水平轴默认旋转 */
        closed?: false;
        straight: true;
        endpoints: readonly [negative: Position, positive: Position];
      }>
    | Readonly<{
        /** 开放曲线轴；可选端点仅用于箭头附近刻度避让，不触发直线 `bounds` 与默认旋转 */
        closed?: false;
        straight?: false;
        endpoints?: readonly [negative: Position, positive: Position];
      }>
  );
