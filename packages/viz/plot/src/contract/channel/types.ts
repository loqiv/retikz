import type {
  DataRecord,
  FieldMeasurementType,
  FieldModel,
  IRDataFieldDefinition,
  IRDataScalarValue,
  ScaleResolution,
  ScaleResolveContext,
} from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type { IRPlot, IRPlotMark, IRPlotPaletteResolution, IRPlotScaleOperation } from '../../schemas';
import type { PlotWarningReporter } from '../runtime';
import type { ChannelScaleResolution, ChannelScaleResolveContext } from '../scale';

/**
 * 逐行通道值解析器；返回 undefined 表示该行不应用该通道
 * @template T 通道解析产出的视觉值类型
 * @param row 当前图元使用的数据行
 * @returns 该行的视觉值；undefined 表示该行不应用此通道
 */
export type ChannelValueResolver<T extends JsonValue = JsonValue> = (row: DataRecord) => T | undefined;

/** 通道交付上下文：提供所属图元与当前数据行（节点、路径与标签宿主共用） */
export type ChannelDeliveryContext = {
  /** 正在下沉的 mark */
  mark: IRPlotMark;
  /** 当前数据行（系列或聚合路径传入其代表行） */
  row: DataRecord;
};

/**
 * 单个通道的逐行交付项：从数据行取值并落到目标 Core IR 宿主
 * @template TTarget 目标 Core IR 宿主类型（节点、路径或其附属标签）
 */
export type ChannelDelivery<TTarget> = {
  /** 通道名（用于诊断与调试） */
  channel: string;
  /** 逐行通道值解析器；返回 undefined 时不覆盖静态基线属性 */
  resolver: ChannelValueResolver;
  /** 把解析值落到目标 Core IR 宿主的既有属性 */
  deliver: (target: TTarget, value: JsonValue, context: ChannelDeliveryContext) => void;
};

type ChannelScaleDescriptorBase = {
  /** 对应的视觉通道注册名 */
  channel: string;
  /** 绑定的数据字段名 */
  field?: string;
  /** 绑定字段的测量类型；类型未知时省略 */
  fieldType?: FieldMeasurementType;
  /** 绑定的比例尺名称；同通道存在多个比例尺时用于图例消歧 */
  scaleName?: string;
};

/** 颜色通道的比例尺描述符，直接携带解析后的颜色比例尺结果 */
export type ColorChannelScaleDescriptor = ChannelScaleDescriptorBase & {
  /** 颜色通道的比例尺解析结果 */
  colorScale: ChannelScaleResolution;
};

/** 通用视觉通道的比例尺描述符，携带定义域、值域与可选底层数学映射 */
export type ValueChannelScaleDescriptor = ChannelScaleDescriptorBase & {
  /** 绑定比例尺的类型标识 */
  scaleType: string;
  /** 映射定义域：连续为 `[min, max]`，分类为有序类别，分箱以 `mapping.thresholds` 为准 */
  domain: ReadonlyArray<IRDataScalarValue>;
  /** 映射值域：色串、半径、不透明度或形状值 */
  range: ReadonlyArray<JsonValue>;
  /** 通道实际使用的数学映射；连续与分箱图例据此采样而不重建算法 */
  mapping?: ScaleResolution;
};

/** 视觉通道比例尺描述符：供图例生成与散点自动留白读取，保证与图元实绘同源 */
export type ChannelScaleDescriptor = ColorChannelScaleDescriptor | ValueChannelScaleDescriptor;

/**
 * 单个视觉通道的解析结果，包含逐行求值器与可选比例尺描述符
 * @template T 通道解析产出的视觉值类型
 */
export type ChannelResolution<T> = {
  /** 逐行通道值解析器 */
  resolver: (row: DataRecord) => T | undefined;
  /** 视觉通道比例尺描述符；无图例或无需向外暴露映射时省略 */
  descriptor?: ChannelScaleDescriptor;
};

/** 通道提交给数学映射的输入与字段语义 */
export type ChannelScaleMappingContext = Partial<ScaleResolveContext> & {
  /** 消费方已确定的字段语义 */
  fieldType?: FieldMeasurementType;
};

/** 视觉通道解析上下文：提供当前 Plot、数据行、字段模型、比例尺解析、主题调色板与诊断能力 */
export type ChannelDefinitionResolveContext = {
  /** 将比例尺操作解析为通用数学映射 */
  resolveScaleMapping: (operation: IRPlotScaleOperation, context?: ChannelScaleMappingContext) => ScaleResolution;
  /** 当前通道所属的完整 Plot 源描述 */
  plot: IRPlot;
  /** 当前解析作用域内的有效数据行 */
  rows: Array<DataRecord>;
  /** 当前数据的完整字段模型；未定类型字段仍保留 */
  model: FieldModel;
  /** 将颜色比例尺操作解析为颜色映射与图例描述 */
  resolveChannelScale: (
    operation: IRPlotScaleOperation,
    values: Array<unknown>,
    context: ChannelScaleResolveContext,
  ) => ChannelScaleResolution;
  /** 按指定的分类排序策略从字段值中推导有序分类域 */
  resolveCategoryDomain: (
    values: Array<unknown>,
    order?: NonNullable<IRDataFieldDefinition['order']>,
  ) => Array<string | number>;
  /** 按注册名称取得从归一化位置到颜色的插值函数 */
  resolveColorScheme: (name: string) => (t: number) => string;
  /** 当前主题解析后的完整调色板（离散颜色、连续与发散色阶方案及分类形状） */
  palette?: Readonly<IRPlotPaletteResolution>;
  /** 当前图元的运行期数据异常诊断上报器 */
  diagnostics?: PlotWarningReporter;
};
