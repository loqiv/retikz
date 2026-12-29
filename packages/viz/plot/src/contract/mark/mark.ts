import type { CssColorValue, IRGraphicStyle, IRPaintValue, IRTextBlock } from '@retikz/core';
import type { DataRecord } from '@retikz/data';

import type { IRPlotChannel } from '../../schemas';
import type { DimensionRole } from '../../shared';
import type { ChannelScaleDescriptor, ChannelValueEvaluator } from '../channel';

/** 下沉、位置调整与域留白共同消费的实例来源 */
export type InputMarkInstance =
  | {
      /** 实例来源种类：独立无数据实例 */
      kind: 'single';
    }
  | {
      /** 实例来源种类：逐行数据实例集合 */
      kind: 'rows';
      /** 变换后的有效数据行列表 */
      rows: Array<DataRecord>;
    };

/** 单个几何目标的真实实例身份，独立实例没有数据行 */
export type MarkInstance =
  | {
      /** 实例种类：独立无数据实例 */
      kind: 'single';
    }
  | {
      /** 实例种类：数据行实例 */
      kind: 'row';
      /** 当前实例对应的数据行 */
      row: DataRecord;
      /** 变换后的数据行索引 */
      transformedIndex: number;
    };

/** 区间图元摆放上下文；每个区间图元构造一次并逐行复用，提供分类带宽与子带划分信息 */
export type IntervalContext = {
  /** 按坐标角色保存的分类带宽与子带划分上下文 */
  byRole: Partial<
    Record<
      DimensionRole,
      {
        /** 当前角色的类别带宽 */
        bandwidth: number;
        /** 分组子带字段；配置 `group` 分组时存在，否则使用整条带宽 */
        group?: string;
        /** 分组取值到子带序号的映射，按数据首次出现顺序排列 */
        seriesRank: Map<string | number, number>;
        /** 单个子带宽度；无分组时等于 `bandwidth` */
        subWidth: number;
      }
    >
  >;
};

/**
 * 一个 mark 解析后可供位置调整、自动留白、图例与下沉共用的纯语义通道集合
 * @description `values` 统一存放所有已解析图元级通道的逐行求值器（含语义通道与可投递通道）；
 *   `text` 与 `labelTexts` 独立保存内置文本与附属标签内容求值器，避免与自定义通道名碰撞；
 *   `scopeStyle` 存放解析期确定的未编码共享静态样式默认值；
 *   `defaultColor` 存放当前图层未绑定颜色时的默认系列色
 */
export type MarkChannels = {
  /** 当前图层未绑定颜色时的默认系列色 */
  defaultColor?: CssColorValue;
  /** 解析期确定的未编码共享静态样式默认值，供图层下沉提升至 `IRScope.defaults.style` */
  scopeStyle?: IRGraphicStyle;
  /** 点图元主文本的逐行内容求值器（含 `encodings.text`、`properties.text` 与运行时 `resolveLabel`） */
  text?: ChannelValueEvaluator<IRTextBlock>;
  /** 按原始标签索引保存的附属标签文本求值器 */
  labelTexts?: Readonly<Record<number, ChannelValueEvaluator<IRTextBlock>>>;
  /** 按通道名称索引的逐行视觉值求值函数 */
  values?: Readonly<Partial<Record<string, ChannelValueEvaluator>>>;
  /** 与实际通道映射同源的图例尺度描述 */
  descriptors?: ReadonlyArray<ChannelScaleDescriptor>;
};

type KnownChannelValueMap = {
  color: CssColorValue;
  fill: IRPaintValue;
  stroke: IRPaintValue;
  size: number;
  strokeWidth: number;
  'ribbon.width': number;
  'ribbon.endWidth': number;
};

/** 按内置已知通道名或扩展通道名读取逐行视觉值求值器；未绑定该通道时返回 `undefined` */
export function getChannelValueEvaluator<TKey extends keyof KnownChannelValueMap>(
  channels: MarkChannels,
  channel: TKey,
): ChannelValueEvaluator<KnownChannelValueMap[TKey]> | undefined;
export function getChannelValueEvaluator(channels: MarkChannels, channel: string): ChannelValueEvaluator | undefined;
export function getChannelValueEvaluator(channels: MarkChannels, channel: string): ChannelValueEvaluator | undefined {
  return channels.values?.[channel];
}

/** 字段收集器：把 mark 声明中引用外部数据源的字段加入集合 */
export type PlotFieldCollector = {
  /** 加入一个字段名；undefined 表示该位置没有字段引用 */
  addField: (field?: string) => void;
  /** 批量加入多个字段名；其中的 `undefined` 会被自动忽略 */
  addFields: (...fields: Array<string | undefined>) => void;
  /** 加入编码引用的字段路径，固定属性不经过字段收集器 */
  addChannel: (channel?: IRPlotChannel) => void;
};

/** 将图元实例来源展开为稳定有序的实例列表；空行集返回空数组 */
export const expandMarkInstances = (input: InputMarkInstance): Array<MarkInstance> =>
  input.kind === 'single'
    ? [{ kind: 'single' }]
    : input.rows.map((row, transformedIndex) => ({ kind: 'row', row, transformedIndex }));

/** 取得图元声明内稳定的实例键；独立实例返回 `'single'`，行实例返回变换后行索引字符串 */
export const formatMarkInstanceKey = (instance: MarkInstance): string =>
  instance.kind === 'single' ? 'single' : String(instance.transformedIndex);
