import type { IRScope, TextBlockMeasurer } from '@retikz/core';
import type { DataRecord, FieldModel, FieldOrderDefinition, IRDataScalarValue, ScaleDefinition } from '@retikz/data';
import type { BoundsInsets, BoundsRect, NumericRange } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  CoordinateAxisLoweringContext,
  CoordinateFrame,
  DimensionRole,
  PositionScale,
  PositionScalePolicy,
  ProvenanceContext,
  TickSet,
} from '../../contract';
import type { AnyMarkDefinition } from '../../providers';
import type { IRPlotAxisGuide, IRPlotCoordinateOperation, PlotMark } from '../../schemas';
import type { MarkDataView } from '../mark';
import type { MarkPaddingContext } from '../scale';

/** 坐标帧解析所需的只读注册表集合 */
export type CoordinateResolveRegistries = Readonly<{
  /** 已合并的坐标系定义注册表 */
  coordinates: ReadonlyMap<string, AnyCoordinateDefinition>;
  /** 已合并的 scale 定义注册表 */
  scales: ReadonlyMap<string, ScaleDefinition>;
  /** 当前请求的图元定义，供实例来源解析 */
  marks: Readonly<Record<PlotMark, AnyMarkDefinition>>;
  /** 当前请求的分类顺序定义 */
  fieldOrders?: ReadonlyMap<string, FieldOrderDefinition>;
}>;

/** 坐标帧解析所需的窄运行时上下文，携带数据、registry、布局输入与 pipeline 注入的下沉回调 */
export type CoordinateResolveContext = {
  /** 自定义数学映射在位置坐标轴上的消费策略 */
  positionScalePolicies?: Readonly<Record<string, PositionScalePolicy>>;
  /** 当前 Plot 入口作用域绑定的 Core 文本块逻辑尺寸测量器 */
  textMeasurer: TextBlockMeasurer;
  /** 当前 lowering 共享的逐点留白求解状态 */
  markPadding?: MarkPaddingContext;
  /** 面板或坐标 scope 的稳定身份 */
  domainPaddingScope?: string;
  /** 实际绘制数据，与共享域训练数据分离 */
  paddingMarkDataViews?: Array<MarkDataView>;
  /** composition 已确定的有效坐标 operation；source.coordinate 缺省时由 pipeline 提供 */
  coordinate?: IRPlotCoordinateOperation;
  /** 当前 plot 绑定的数据行 */
  rows: Array<DataRecord>;
  /** 当前数据的完整字段模型；未定类型字段仍保留 */
  model: FieldModel;
  /** 画布宽度 */
  width: number;
  /** 画布高度 */
  height: number;
  /** guide / label 使用的基础字号 */
  fontSize: number;
  /** guide title / composition label 固定间距 */
  labelGap?: number;
  /** 用户传入的边距覆盖 */
  margin?: Partial<BoundsInsets>;
  /** layout / decoration 触发的自动预留 */
  layoutReserve?: Partial<BoundsInsets>;
  /** legend 预留区域，由 pipeline 在 layout 协调阶段计算 */
  legendReserve?: Partial<BoundsInsets>;
  /** overlay scope 共享的目标 plotArea */
  plotAreaOverride?: BoundsRect;
  /** 指定 role 的最终 range */
  roleRangeOverrides?: Partial<Record<DimensionRole, NumericRange>>;
  /** 坐标轴与网格的 role 边界覆盖；空对象使用布局范围，省略时沿用最终 role range，刻度仍使用映射比例尺 */
  guideRoleRangeOverrides?: Partial<Record<DimensionRole, NumericRange>>;
  /** provenance 上下文 */
  provenance?: ProvenanceContext;
  /** 坐标帧解析使用的定义注册表集合 */
  registries: CoordinateResolveRegistries;
  /** 按 mark 切分的数据视图 */
  markDataViews?: Array<MarkDataView>;
  /** 某 role 的共享数据视图覆盖 */
  roleMarkDataViews?: Record<string, Array<MarkDataView>>;
  /** 坐标轴下沉入口（优先坐标帧专属 `lowerAxis`，缺省回退通用曲轴） */
  lowerCoordinateAxis: (frame: CoordinateFrame, context: CoordinateAxisLoweringContext) => Array<IRScope | null>;
  /** 解析轴 / 网格候选刻度；由 resolve 层实现，provider 通过 contract callback 消费 */
  resolveGuideTicks: (
    scale: PositionScale,
    source?: NonNullable<IRPlotAxisGuide['ticks']>,
    labelFormat?: Exclude<IRPlotAxisGuide['tickLabels'], false | undefined>,
  ) => TickSet;
  /** 按 guide density 从候选刻度中筛出可见刻度 */
  sampleVisibleGuideTicks: (
    ticks: TickSet,
    source: NonNullable<IRPlotAxisGuide['ticks']> | undefined,
    coordinate: (value: IRDataScalarValue) => number,
  ) => TickSet;
};

/** mark / guide 共用的坐标投影帧及收敛期复用的坐标轴层 */
export type CoordinateFrameResolution = {
  /** mark、guide 与 locator 共用的坐标投影帧 */
  frame: CoordinateFrame;
  /** 已按最终坐标帧下沉的坐标轴层（已过滤空轴，与收敛轮复用，无重复下沉） */
  axisLayers: Array<IRScope>;
  /** 与参与布局的 `axisGuides` 一一对应的原始下沉槽位（空轴为 `null`，供分面局部复用） */
  axisLayerSlots: ReadonlyArray<IRScope | null>;
  /** 由区间边界等图元推导出的按角色自定义刻度（供独立 axis/grid 下沉复用） */
  axisTicksByRole: Partial<Record<DimensionRole, TickSet>>;
  /** 已扣除 decoration 预留的绘图区 */
  plotArea: BoundsRect;
};
