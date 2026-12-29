import type { ResolvedThemeTokens, TextBlockMeasurer } from '@retikz/core';
import type { DataRecord, FieldModel, FieldOrderDefinition, ScaleDefinition } from '@retikz/data';
import type { BoundsInsets, BoundsRect, NumericRange } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  CoordinateAxisLayout,
  CoordinateFrame,
  CoordinateGuideCapability,
  PositionScalePolicy,
  TickSet,
} from '../../contract';
import type { IRPlotCoordinateOperation } from '../../schemas';
import type { DimensionRole } from '../../shared';
import type { MarkDataView } from '../mark';
import type { MarkPaddingContext } from '../scale';
import type { CoordinateProjectionBinding } from './projection';

/** 坐标帧解析所需的只读注册表集合 */
export type CoordinateResolveRegistries = Readonly<{
  /** 已合并的坐标系定义注册表 */
  coordinates: ReadonlyMap<string, AnyCoordinateDefinition>;
  /** 已合并的 scale 定义注册表 */
  scales: ReadonlyMap<string, ScaleDefinition>;
  /** 当前请求的分类顺序定义 */
  fieldOrders?: ReadonlyMap<string, FieldOrderDefinition>;
}>;

/** 坐标帧解析所需的窄运行时上下文，携带数据、registry 与布局输入 */
export type CoordinateResolveContext = {
  /** 自定义数学映射在位置坐标轴上的消费策略 */
  positionScalePolicies?: Readonly<Record<string, PositionScalePolicy>>;
  /** 当前 Plot 入口作用域绑定的 Core 文本块逻辑尺寸测量器 */
  textMeasurer: TextBlockMeasurer;
  /** 当前宿主主题的已解析设计令牌 */
  themeTokens?: ResolvedThemeTokens;
  /** 当前编译共享的逐点留白求解状态 */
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
  /** legend 预留区域，由 pipeline 在 layout 协调阶段计算 */
  legendReserve?: Partial<BoundsInsets>;
  /** overlay scope 共享的目标 plotArea */
  plotAreaOverride?: BoundsRect;
  /** 指定 role 的最终 range */
  roleRangeOverrides?: Partial<Record<DimensionRole, NumericRange>>;
  /** 可选的坐标轴与网格角色视觉跨度覆盖；省略时沿用坐标系自身布局范围，刻度仍由当前映射比例尺决定 */
  guideRoleRanges?: Partial<Record<DimensionRole, NumericRange>>;
  /** 坐标帧解析使用的定义注册表集合 */
  registries: CoordinateResolveRegistries;
  /** 按 mark 切分的数据视图 */
  markDataViews?: Array<MarkDataView>;
  /** 某 role 的共享数据视图覆盖 */
  roleMarkDataViews?: Record<string, Array<MarkDataView>>;
};

/** mark / guide 共用的坐标投影帧、独立投影绑定与纯领域轴布局结果 */
export type CoordinateFrameResolution = {
  /** mark、位置调整与定位器共用的纯空间坐标帧 */
  frame: CoordinateFrame;
  /** 当前坐标系计算出的绘图区 */
  plotArea: BoundsRect;
  /** 应用 `roleRangeOverrides` 前各角色的有效逻辑跨度（已含 `reverse` 方向） */
  logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>;
  /** 可选的坐标系专属空间引导几何能力；省略时轴布局回退通用曲轴，二维满足 `canProjectSegment` 的坐标系自动启用默认正交网格投影 */
  guides?: CoordinateGuideCapability;
  /** 由 `CoordinateDefinition` 单源派生的独立投影校验与伴生通道绑定（不污染运行时 `CoordinateFrame`） */
  projection: CoordinateProjectionBinding;
  /** 与参与布局的 `axisGuides` 一一对应的纯领域轴布局槽位（空轴为 `null`，供分面局部复用与下沉发射） */
  axisLayouts: ReadonlyArray<CoordinateAxisLayout | null>;
  /** 由区间边界等图元推导出的按角色自定义刻度（供独立 axis/grid 下沉复用） */
  axisTicksByRole: Partial<Record<DimensionRole, TickSet>>;
};
