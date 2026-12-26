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
import type { TickSet } from '../scale';

/** 单条坐标轴经 `resolve` 层预解析后的候选与可见刻度输入 */
export type InputAxisLayout = Readonly<{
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
  /** 指向刻度外侧的屏幕单位法向量 */
  normal: Vector2;
  /** 沿坐标轴方向的屏幕单位切向量 */
  tangent: Vector2;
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
  /** 文本块内水平对齐方式（复用 Core `NodeTextAlign` 值原子）；省略按 `'center'` 处理 */
  textAlign?: NodeTextAlign;
  /** 可选样式覆写（不含 `textAlign`，对齐统一由顶层 `textAlign` 表达）；省略时由下沉阶段从对应 `IRPlotAxisGuide` 部件继承 */
  style?: Omit<IRPlotGuideTextStyle, 'textAlign'>;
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
  axes: ReadonlyArray<InputAxisLayout>;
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

/** 单条网格线的几何投影上下文 */
export type CoordinateGridLineContext = Readonly<{
  /** 网格线对应的坐标位置角色 */
  role: DimensionRole;
  /** 网格线在该角色输出空间中的投影坐标值 */
  coordinate: number;
  /**
   * 可选的角色视觉跨度范围覆盖
   * @description 显式给出的角色以该范围决定网格跨度，未列角色或省略整个对象时沿用当前坐标系自身布局范围
   */
  roleRanges?: Partial<Record<DimensionRole, NumericRange>>;
}>;

/** 传给 `CoordinateGuideDefinition.projectGridLine` 的扩展网格投影上下文（附带逻辑跨度基线） */
export type CoordinateGridProjectionContext = CoordinateGridLineContext &
  Readonly<{
    /** 坐标系在应用 `roleRangeOverrides` 前各角色的有效逻辑跨度（已含 `reverse` 方向） */
    logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>;
  }>;

/** 坐标系提供的空间引导几何能力（仅产出纯领域轴布局与网格路径命令，不产出 Core 场景树 IR） */
export type CoordinateGuideCapability = Readonly<{
  /**
   * 将坐标位置角色映射为轴/网格批量判重使用的规范角色名（可选）
   * @description 例如极坐标将 `x` / `y` 分别映射为 `angular` / `radial`；省略时直接使用原位置角色名
   * @param role 待规范化的坐标位置角色
   * @returns 批量位置唯一性校验使用的规范角色名
   */
  axisRoleName?: (role: DimensionRole) => string;
  /**
   * 按当前坐标系几何计算坐标轴布局（可选）
   * @description 须按 `context.axes` 原顺序返回等长数组，空轴保留 `null` 槽位；省略时回退通用曲轴布局
   * @param context 坐标轴几何布局上下文（含预解析逐轴输入、逻辑跨度、字号、测量器与可选跨度覆盖）
   * @returns 与 `context.axes` 等长且一一对应的轴布局数组，空轴位置为 `null`
   */
  layoutAxes?: (context: CoordinateAxisLayoutContext) => Array<CoordinateAxisLayout | null>;
  /**
   * 将单条网格线投影为 Core `PathCommand` 二维几何路径（可选）
   * @description 设为 `null` 表示该坐标系显式不绘制网格（如一维直线轴），在刻度解析前静默跳过；省略（`undefined`）时，满足 `canProjectSegment` 的二维坐标系自动启用正交参数采样拟合兜底，一维或三维及以上坐标系在作者显式启用 `guide.grid` 时 fail-loud；提供函数时返回 `null` 表示该位置无可绘网格线
   * @param context 单条网格线的角色、输出空间投影坐标与可选跨度覆盖
   * @returns 网格线二维几何路径命令；该位置无可绘网格线时返回 `null`
   */
  projectGridLine?: ((context: CoordinateGridLineContext) => ReadonlyArray<PathCommand> | null) | null;
}>;
