import type { FieldModel, DataRecord, IRDataFieldDefinition } from '@retikz/data';

import type {
  ChannelDefinitionResolveContext,
  ChannelScaleResolution,
  ChannelScaleResolveContext,
  LabelResolver,
  PlotWarningReporter,
} from '../../contract';
import type { AnyMarkDefinition, ChannelRegistry } from '../../providers';
import type { IRPlot, IRPlotPaletteResolution, IRPlotScaleOperation, PlotMark } from '../../schemas';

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
  resolveScaleMapping: ChannelDefinitionResolveContext['resolveScaleMapping'];
  /** 当前 plot source，用于 definition 读取 scale / data model 等声明 */
  plot: IRPlot;
  /** 当前 mark 实际消费的数据行 */
  rows: Array<DataRecord>;
  /** 当前数据的完整字段模型；未定类型字段仍保留 */
  model: FieldModel;
  /** 通道解析使用的定义注册表集合 */
  registries: ChannelResolveRegistries;
  /** 当前 mark / series 的默认颜色 */
  defaultColor: string;
  /** 由 resolve/scale 提供的 channel scale resolver */
  resolveChannelScale: (
    operation: IRPlotScaleOperation,
    values: Array<unknown>,
    context: ChannelScaleResolveContext,
  ) => ChannelScaleResolution;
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
