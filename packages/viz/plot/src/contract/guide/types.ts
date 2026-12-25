import type { IRPathArrow, IRTextBlock, NodeTextAlign, TextBlockMeasurer, TextBlockMetrics } from '@retikz/core';
import type { ValueOf } from '@retikz/foundation';
import type { NumericRange, Position, Vector2 } from '@retikz/math';

import type { IRPlotAxisGuide, IRPlotGuideTextStyle } from '../../schemas';
import type { DimensionRole } from '../coordinate/types';
import type { TickSet } from '../scale';

/** 图例呈现形态 */
export const LegendForm = {
  /** 离散色块 */
  Swatch: 'swatch',
  /** 连续色带 */
  Ramp: 'ramp',
  /** 梯度尺寸符号 */
  Size: 'size',
  /** 离散形状符号 */
  Symbol: 'symbol',
} as const;

/** 图例呈现形态取值 */
export type LegendForm = ValueOf<typeof LegendForm>;

/** 坐标空间中的二维几何曲线（不耦合 Core Path/Scope，供轴基线与网格线共享） */
export type CoordinateCurve =
  | Readonly<{
      /** 折线或直线段 */
      kind: 'polyline';
      /** 有序屏幕顶点序列（至少 2 个有限点） */
      points: ReadonlyArray<Position>;
      /** 是否闭合回连首点；省略为 `false` */
      closed?: boolean;
    }>
  | Readonly<{
      /** 完整圆周 */
      kind: 'circle';
      /** 圆心屏幕坐标 */
      center: Position;
      /** 圆周半径（正有限数） */
      radius: number;
    }>
  | Readonly<{
      /** 圆弧段 */
      kind: 'arc';
      /** 圆心屏幕坐标 */
      center: Position;
      /** 圆弧半径（正有限数） */
      radius: number;
      /** 起始角度（度，屏幕 `0° = +x`，顺时针向 `+y`） */
      startAngle: number;
      /** 终止角度（度） */
      endAngle: number;
    }>;

/** 坐标轴基线布局 */
export type AxisBaselineLayout = Readonly<{
  /** 轴基线几何曲线 */
  curve: CoordinateCurve;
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

/** 坐标轴几何布局上下文（不含溯源等下沉期字段） */
export type CoordinateAxisLayoutContext = Readonly<{
  /** 待布局的坐标轴引导配置列表 */
  guides: ReadonlyArray<IRPlotAxisGuide>;
  /** 引导标签与标题使用的基础字号 */
  fontSize: number;
  /** 坐标轴标题与刻度标签之间的固定间距 */
  labelGap?: number;
  /** Core 文本块逻辑尺寸测量器 */
  textMeasurer: TextBlockMeasurer;
  /** 按角色覆盖的自定义刻度（如区间边界推导出的刻度） */
  axisTicksByRole?: Partial<Record<DimensionRole, TickSet>>;
  /**
   * 可选的角色视觉跨度范围覆盖
   * @description 显式给出的角色以该范围决定轴线跨度，未列角色或省略整个对象时沿用当前坐标系自身布局范围；刻度位置仍由当前映射比例尺决定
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

/** 坐标系提供的空间引导几何能力（仅产出纯领域轴布局与网格曲线，不产出 Core IR） */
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
   * @description 须按 `context.guides` 原顺序返回等长数组，空轴保留 `null` 槽位；省略时回退通用曲轴布局
   * @param context 坐标轴几何布局上下文（含轴配置列表、字号、测量器与可选跨度覆盖）
   * @returns 与 `context.guides` 等长且一一对应的轴布局数组，空轴位置为 `null`
   */
  layoutAxes?: (context: CoordinateAxisLayoutContext) => Array<CoordinateAxisLayout | null>;
  /**
   * 将单条网格线投影为几何曲线（可选）
   * @description 省略（`undefined`）表示不支持网格，作者显式启用并派发到当前帧的 `guide.grid` 将 fail-loud；设为 `null` 表示该坐标系显式不绘制网格（如一维直线轴），在刻度解析前静默跳过；提供函数时返回 `null` 表示该位置无可绘网格线
   * @param context 单条网格线的角色、输出空间投影坐标与可选跨度覆盖
   * @returns 网格线二维几何曲线；该位置无可绘网格线时返回 `null`
   */
  projectGridLine?: ((context: CoordinateGridLineContext) => CoordinateCurve | null) | null;
}>;
