import type { CssColorValue, IRTextBlock } from '@retikz/core';
import type { DataRecord, FieldModel, IRDataFieldDefinition, ScaleResolution } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type {
  AnyChannelDefinition,
  AnyCoordinateDefinition,
  ChannelValueEvaluator,
  ColorScale,
  LabelResolver,
  MarkChannels,
} from '../../contract';
import type { AnyMarkDefinition } from '../../providers';
import type { IRPlot, IRPlotPaletteResolution, IRPlotScaleOperation, PlotMark } from '../../schemas';
import type { ChannelScaleMappingContext, ChannelScaleResolveContext } from '../scale';

/** 通道解析所需的只读注册表集合 */
export type ChannelResolveRegistries = Readonly<{
  /** 已合并的 channel definitions */
  channels: ReadonlyMap<string, AnyChannelDefinition>;
  /** 内置图元行为定义，供 Core 宿主匹配与 operation validation 使用 */
  marks: Readonly<Record<PlotMark, AnyMarkDefinition>>;
  /** 可选坐标系注册表，用于按需解析坐标系伴生单元投影通道（如 `polar.pull`）及其归属校验 */
  coordinates?: ReadonlyMap<string, AnyCoordinateDefinition>;
}>;

/** 通道解析器的窄上下文 */
export type ChannelResolveContext = {
  /** 共享数学比例尺映射解析函数 */
  resolveScaleMapping: (operation: IRPlotScaleOperation, context?: ChannelScaleMappingContext) => ScaleResolution;
  /** 当前 plot source，用于读取命名 scale 声明 */
  plot: IRPlot;
  /** 当前 mark 实际消费的数据行 */
  rows: Array<DataRecord>;
  /** 当前数据的完整字段模型；未定类型字段仍保留 */
  model: FieldModel;
  /** 通道解析使用的定义注册表集合 */
  registries: ChannelResolveRegistries;
  /** 当前 mark / series 的默认颜色 */
  defaultColor: CssColorValue;
  /** 由 resolve/scale 提供的 channel scale resolver */
  resolveChannelScale: (
    operation: IRPlotScaleOperation,
    values: Array<unknown>,
    context: ChannelScaleResolveContext,
  ) => ColorScale;
  /** 按 IR data.model 的 order 计算分类 domain */
  resolveCategoryDomain: (
    values: Array<unknown>,
    order?: NonNullable<IRDataFieldDefinition['order']>,
  ) => Array<string | number>;
  /** 解析命名配色 scheme */
  resolveColorScheme: (name: string) => (t: number) => string;
  /** 当前主题解析后的完整调色板 */
  palette?: Readonly<IRPlotPaletteResolution>;
  /** 当前图元所属坐标作用域的坐标系类型标识，用于校验坐标系伴生通道归属 */
  coordinateType?: string;
  /** 按 mark id 注入内置标签文本的运行时回调 */
  resolveLabel?: Record<string, LabelResolver>;
};

/** 文本字段求值的诊断绑定（保留字段求值器与固定文本回退，供下沉期按显式行号上报缺失/非法告警） */
export type TextChannelDiagnosticBinding = Readonly<{
  /** 绑定的数据字段名 */
  field: string;
  /** 字段求值为 `undefined` 时的静态回退文本 */
  fixedText?: IRTextBlock;
  /** 纯字段文本求值函数（未命中时返回 `undefined`，不含静态回退） */
  evaluateField: ChannelValueEvaluator<IRTextBlock>;
}>;

/** 单个附属标签通道的纯领域求值绑定（内置与自定义标签通道共用） */
export type LabelChannelEvaluator = Readonly<{
  /** 通道名 */
  channel: string;
  /** 绑定的数据字段名 */
  field: string;
  /** 诊断与异常定位前缀（如 `Mark "m1" label[0].textColor`） */
  location: string;
  /** 逐行求值并已挂载标签求值异常包装的纯求值函数 */
  evaluate: ChannelValueEvaluator<JsonValue>;
}>;

/** 图元所有附属标签按原始索引分组的通道求值器表 */
export type MarkLabelChannelEvaluators = Readonly<
  Record<number, Readonly<Record<string, LabelChannelEvaluator | undefined>>>
>;

/** 图元通道完整解析结果（纯领域求值器与字段诊断元数据，零 Core IR 与可变诊断依赖） */
export type MarkChannelResolution = Readonly<{
  /** 纯语义图元通道集合（供 placement / domainPadding / legend / compile 与 lower 消费） */
  channels: MarkChannels;
  /** 已绑定图元通道名到数据字段名的映射（供下沉期显式行级诊断上报） */
  channelFields?: Readonly<Record<string, string>>;
  /** 图元主体文本字段诊断绑定（仅字段绑定且无运行时 `resolveLabel` 覆写时存在） */
  textDiagnostic?: TextChannelDiagnosticBinding;
  /** 按原始标签索引分组的标签文本字段诊断绑定 */
  labelTextDiagnostics?: Readonly<Record<number, TextChannelDiagnosticBinding>>;
  /** 按原始标签索引分组的附属标签通道求值器（内置与自定义标签通道共用） */
  labelEvaluators?: MarkLabelChannelEvaluators;
}>;
