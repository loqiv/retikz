import type { IRGraphicStyle, IRPaintValue } from '@retikz/core';
import type {
  DataRecord,
  DataView,
  FieldMeasurementType,
  IRDataFieldDefinition,
  IRDataScalarValue,
  ScaleResolution,
} from '@retikz/data';
import type { JsonValue, ValueOf } from '@retikz/foundation';
import type { NumericRange } from '@retikz/math';

import type { IRPlotMark, IRPlotPaletteResolution, IRPlotScaleOperation } from '../../schemas';
import type { ChannelScaleResolution } from '../scale';

/** 视觉通道绑定时的消费目标 */
export const ChannelTarget = {
  /** 图元或坐标系级语义消费，不直接写入固定 Core IR 宿主 */
  Mark: 'mark',
  /** 直接投递到 Core 节点宿主 */
  Node: 'node',
  /** 直接投递到 Core 路径宿主 */
  Path: 'path',
  /** 直接投递到 Core 节点标签宿主 */
  NodeLabel: 'nodeLabel',
  /** 直接投递到 Core 路径标签宿主 */
  PathLabel: 'pathLabel',
} as const;

/** 视觉通道绑定时的消费目标取值 */
export type ChannelTarget = ValueOf<typeof ChannelTarget>;

/**
 * 逐行通道值求值器；返回 `undefined` 表示该行不应用该通道
 * @template T 通道解析产出的视觉值类型
 * @param row 当前图元使用的数据行
 * @returns 该行的视觉值；`undefined` 表示该行不应用此通道
 */
export type ChannelValueEvaluator<T extends JsonValue = JsonValue> = (row: DataRecord) => T | undefined;

/** 通道交付上下文：提供所属图元、当前数据行与 Core 权威图形样式合并能力（节点、路径与标签宿主共用） */
export type ChannelDeliveryContext = Readonly<{
  /** 正在下沉的 mark */
  mark: IRPlotMark;
  /** 当前数据行（系列或聚合路径传入其代表行） */
  row: DataRecord;
  /** 合并 Core 图形样式（含 `opacity` 各通道因子的权威合并语义），避免通道定义直接导入 Core 运行时 */
  mergeGraphicStyle: (base: IRGraphicStyle | undefined, patch: IRGraphicStyle) => IRGraphicStyle;
}>;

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
 * 单个视觉通道的绑定结果，包含逐行求值器与可选比例尺描述符
 * @template T 通道解析产出的视觉值类型
 */
export type ChannelResolution<T> = {
  /** 逐行通道值求值器 */
  evaluate: (row: DataRecord) => T | undefined;
  /** 视觉通道比例尺描述符；无图例或无需向外暴露映射时省略 */
  descriptor?: ChannelScaleDescriptor;
};

/** 分布省略比例尺联合中的 `name` 字段，保留各具体比例尺分支的专有配置 */
export type DefaultChannelScale<TScale extends IRPlotScaleOperation = IRPlotScaleOperation> =
  TScale extends IRPlotScaleOperation ? Omit<TScale, 'name'> : never;

/**
 * 数值视觉通道的默认映射和校验配置
 * @description 比例尺优先级：已绑定 `context.scale` > `defaultScale` > 由 `range` 合成的 `linear` 比例尺。
 *   `validateValue` 同时约束静态 `mapping.range`（绑定期报错）与逐行输出（行级返回 `undefined`）；
 *   `validateInput` 在比例尺映射前拦截非法有限原始数值（行级返回 `undefined`）
 */
export type NumericChannelOptions = Readonly<{
  /** 默认输出区间（无显式比例尺且未指定 `defaultScale` 时自动合成 `linear`；显式比例尺未声明 `range` 时也作为兜底范围） */
  range?: NumericRange;
  /** 未显式绑定命名比例尺时使用的默认比例尺配置；省略且提供 `range` 时默认使用 `linear` */
  defaultScale?: DefaultChannelScale;
  /** 内置连续映射的默认钳位策略（按 `operation.clamp ?? options.clamp` 生效） */
  clamp?: boolean;
  /** 是否对输出取整 */
  integer?: boolean;
  /** 目标通道附加的原始输入有限数值约束（在比例尺映射前拦截非法原始值，如负 `size`） */
  validateInput?: (raw: number) => boolean;
  /** 目标通道附加的有限数值输出约束（同时校验静态 `range` 与逐行映射输出） */
  validateValue?: (value: number) => boolean;
}>;

/** 颜色视觉通道的映射配置 */
export type PaintChannelOptions = Readonly<{
  /** 连续或时间字段未显式绑定颜色比例尺时是否报错（默认为 `true`） */
  requireScaleForContinuous?: boolean;
}>;

/**
 * 直接字段解析通道的校验配置（不支持绑定比例尺）
 * @template T 原始字段解析成功时返回的视觉值类型
 */
export type DirectChannelOptions<T> = Readonly<{
  /** 允许绑定的字段测量类型；省略表示不做类型限制，冲突时在绑定期报错 */
  expectedFieldType?: FieldMeasurementType;
  /** 将数据行中的原始字段值转换为目标视觉值；返回 `undefined` 表示该行跳过并触发行级诊断 */
  parse: (value: unknown) => T | undefined;
}>;

/**
 * 通用属性比例尺映射配置
 * @description `operation` 省略时使用当前绑定的 `context.scale`（两者均省略时报错）；
 *   `values` 省略时从 `context.dataView.rows` 提取绑定字段标量；`fieldType` 省略时取 `context.fieldType`
 */
export type AttributeMappingOptions = Readonly<{
  /** 显式指定或合成的比例尺操作；省略时取当前绑定 `context.scale` */
  operation?: IRPlotScaleOperation;
  /** 覆盖训练值序列；省略时从 `dataView.rows` 按绑定字段提取标量 */
  values?: ReadonlyArray<IRDataScalarValue>;
  /** 覆盖字段测量类型；省略时取 `context.fieldType` */
  fieldType?: FieldMeasurementType;
  /** 比例尺未显式声明 `range` 时的默认输出范围 */
  defaultRange?: ReadonlyArray<string> | ReadonlyArray<number>;
  /** 供自定义颜色插值比例尺使用的命名插值器映射 */
  interpolators?: ReadonlyMap<string, (fraction: number) => string>;
}>;

/** 视觉通道绑定阶段可用的预绑定映射能力集合 */
export type ChannelMappingCapabilities = Readonly<{
  /** 按数值通道契约解析逐行有限数值与可选图例描述符 */
  numeric: (options?: NumericChannelOptions) => ChannelResolution<number>;
  /** 按颜色比例尺契约解析逐行颜色值与图例描述符 */
  paint: (options?: PaintChannelOptions) => ChannelResolution<IRPaintValue>;
  /** 按直接字段解析契约校验并解析非比例尺视觉值（绑定 `scale` 时报错） */
  direct: <T>(options: DirectChannelOptions<T>) => ChannelResolution<T>;
  /** 解析绑定或合成比例尺操作为底层 `ScaleResolution`，与图例采样共享同一数学映射 */
  attribute: (options?: AttributeMappingOptions) => ScaleResolution;
  /** 按分类排序策略从值序列推导有序分类域（省略 `values` 时取绑定字段列，省略 `order` 时取 `fieldOrder`） */
  categoryDomain: (
    values?: ReadonlyArray<unknown>,
    order?: NonNullable<IRDataFieldDefinition['order']>,
  ) => ReadonlyArray<string | number>;
  /** 按注册名称获取 `[0, 1] -> color` 配色插值函数；未注册时报错 */
  requireColorInterpolator: (schemeName: string) => (t: number) => string;
  /** 当前主题解析后的完整调色板（离散颜色、连续与发散色阶方案及分类形状） */
  palette: Readonly<IRPlotPaletteResolution> | undefined;
}>;

/**
 * 视觉通道绑定上下文
 * @description 移除了完整 `IRPlot`、底层解析回调与行级诊断上报权限，统一由上层完成字段与比例尺预查；
 *   保留当前作用域的 `dataView` 以支持全列统计与自定义训练样本通道
 */
export type ChannelBindingContext = Readonly<{
  /** 当前注册的视觉通道名称 */
  channel: string;
  /** 当前通道消费的目标宿主类型 */
  target: ChannelTarget;
  /** 当前绑定的图元源描述 */
  mark: IRPlotMark;
  /** 绑定的数据字段路径 */
  field: string;
  /** 字段在字段模型中已知的测量类型；未声明时为 `undefined`，可按需调用 `inferFieldType()` */
  fieldType?: FieldMeasurementType;
  /** 字段在字段模型中声明的分类排序策略 */
  fieldOrder?: NonNullable<IRDataFieldDefinition['order']>;
  /** 若绑定引用了具名比例尺，已由 `resolve` 层完成查表并校验存在性；未绑定比例尺时为 `undefined` */
  scale?: IRPlotScaleOperation;
  /** 当前图元作用域的有效数据视图（行集与字段模型） */
  dataView: DataView;
  /** 按绑定字段路径读取单行原始值 */
  read: (row: DataRecord) => unknown;
  /** 当 `fieldType` 未声明时，基于当前数据视图惰性推断绑定字段测量类型 */
  inferFieldType: () => FieldMeasurementType | undefined;
  /** 预绑定的通道映射能力集合 */
  mapping: ChannelMappingCapabilities;
}>;
