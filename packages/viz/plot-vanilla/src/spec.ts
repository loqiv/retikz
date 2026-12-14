import type { ExternalDatasets } from '@retikz/data';
import type { RequireExactlyOne } from '@retikz/foundation';
import type { IRPlot, PlotsLoweringOptions, PreparedPlotData } from '@retikz/plot';
import type { InputEmbed, InputScope } from '@retikz/vanilla';
import { embed } from '@retikz/vanilla';

import { plotInputEmbedAdapter } from './adapter';
import type { InputPlot, InputPlotMark } from './normalize/plot';
import { normalizePlot } from './normalize/plot';

/** Plot 嵌入到场景时可选的面板 Scope 输入 */
export type InputPlotPanel = Pick<InputScope, 'clip' | 'position' | 'theme' | 'transforms' | 'zIndex'>;

/** Plot 来源的二选一互斥输入 */
export type PlotSource = RequireExactlyOne<{
  /** 需要经 Plot Vanilla 归一化的编写输入 */
  readonly input: InputPlot;
  /** 已完成的 `IRPlot` 规范 */
  readonly spec: IRPlot;
}>;

/** 传入 `plotInputEmbedAdapter` 的嵌入式 Plot 属性 */
export type InputPlotEmbed = PlotSource &
  RequireExactlyOne<{
    /** 按数据引用名索引的外部行数据集，与 `preparedData` 互斥 */
    readonly datasets: ExternalDatasets;
    /** 已完成的 Plot 数据计算结果，与 `datasets` 互斥 */
    readonly preparedData: PreparedPlotData;
  }> &
  Readonly<{
    /** 将绘图描述下沉为 Core 图元时的运行时选项 */
    lowerOptions?: PlotsLoweringOptions;
    /** 作用于 Plot 根节点的可选面板 Scope 配置 */
    panel?: InputPlotPanel;
  }>;

/**
 * 从 Plot 编写输入创建标准 `IRPlot`
 * @template TMark 输入中包含的图元类型
 * @param input Plot 编写输入
 * @returns 归一化后的 `IRPlot`
 */
export const plot = <TMark extends InputPlotMark>(input: InputPlot<TMark>): IRPlot => normalizePlot(input);

/**
 * 将显式 `PlotSource` 收敛为 `IRPlot`；若本身已是 `spec` 则直接返回原对象
 * @param source 二选一的 Plot 编写输入或已完成 IR
 * @returns 对应的 `IRPlot`
 */
export const normalizePlotSource = (source: PlotSource): IRPlot =>
  source.input === undefined ? source.spec : normalizePlot(source.input);

/**
 * 构造可由 `plotInputEmbedAdapter` 消费的 `InputEmbed`
 * @param source Plot 编写输入或已完成 IR
 * @param datasets 按引用名索引的外部行数据集
 * @param lowerOptions 可选的 Plot 下沉与编译选项
 * @returns 可嵌入场景树的 `InputEmbed<InputPlotEmbed>`
 */
export const embedPlot = (
  source: PlotSource,
  datasets: ExternalDatasets,
  lowerOptions?: PlotsLoweringOptions,
): InputEmbed<InputPlotEmbed> => {
  const id = source.input === undefined ? source.spec.id : source.input.id;
  return embed({
    adapter: plotInputEmbedAdapter,
    ...(id === undefined ? {} : { id }),
    props: {
      ...source,
      datasets,
      ...(lowerOptions === undefined ? {} : { lowerOptions }),
    },
  });
};
