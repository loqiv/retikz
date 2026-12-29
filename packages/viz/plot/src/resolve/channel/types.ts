import type { CssColorValue } from '@retikz/core';
import type { DataRecord, FieldModel, IRDataFieldDefinition, ScaleResolution } from '@retikz/data';
import type { JsonValue } from '@retikz/foundation';

import type {
  AnyChannelDefinition,
  ChannelValueEvaluator,
  ColorScale,
  LabelResolver,
  MarkChannels,
} from '../../contract';
import type { AnyMarkDefinition, ChannelRegistry, MarkCoreHost } from '../../providers';
import type { IRPlot, IRPlotPaletteResolution, IRPlotScaleOperation, PlotMark } from '../../schemas';
import type { ChannelScaleMappingContext, ChannelScaleResolveContext } from '../scale';
import type { PlotWarningReporter } from './diagnostics';

/** 通道解析所需的只读注册表集合 */
export type ChannelResolveRegistries = Readonly<{
  /** 已合并的 channel definitions */
  channels: ChannelRegistry;
  /** 内置图元行为定义，供 Core 宿主匹配与 operation validation 使用 */
  marks: Readonly<Record<PlotMark, AnyMarkDefinition>>;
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
  /** 当前图元的运行期数据异常诊断上报器 */
  diagnostics?: PlotWarningReporter;
  /** 按 mark id 注入内置标签文本的运行时回调 */
  resolveLabel?: Record<string, LabelResolver>;
};

/** 已解析待投递到图元宿主的单条通道绑定（纯领域绑定，不承载 Core 写入器闭包） */
export type ChannelDeliveryBinding = Readonly<{
  /** 通道名 */
  channel: string;
  /** 对应的通道定义，供 pipeline 按宿主类型读取 `deliver` 写入器 */
  definition: AnyChannelDefinition;
  /** 逐行求值并已挂载单源缺失诊断上报的求值函数 */
  evaluate: ChannelValueEvaluator<JsonValue>;
}>;

/** 已解析待投递到附属标签宿主的单条通道绑定 */
export type LabelChannelDeliveryBinding = Readonly<{
  /** 通道名 */
  channel: string;
  /** 对应的通道定义，供 pipeline 按宿主类型读取 `deliver` 写入器 */
  definition: AnyChannelDefinition;
  /** 诊断与异常定位前缀（如 `Mark "m1" label[0].textColor`） */
  location: string;
  /** 逐行求值并已挂载标签求值异常包装与单源缺失诊断上报的求值函数 */
  evaluate: ChannelValueEvaluator<JsonValue>;
}>;

/** 单个图元的纯领域待投递通道绑定集合（零 Core IR 类型依赖） */
export type MarkChannelBindings = Readonly<{
  /** 图元对应的 Core 宿主类型 */
  host: MarkCoreHost;
  /** 面向图元本体的待投递通道列表 */
  mark: ReadonlyArray<ChannelDeliveryBinding>;
  /** 按标签序号索引的待投递标签通道列表 */
  labels?: Readonly<Record<number, ReadonlyArray<LabelChannelDeliveryBinding>>>;
}>;

/** 图元通道完整解析结果：纯语义 `channels` 与供 pipeline 绑定执行 `deliver` 的 `bindings` */
export type MarkChannelResolution = Readonly<{
  /** 纯语义图元通道集合（供 placement / domainPadding / legend / compile 与 lower 消费） */
  channels: MarkChannels;
  /** 供 pipeline 绑定 `ChannelDefinition.deliver` 执行的待投递绑定 */
  bindings: MarkChannelBindings;
}>;
