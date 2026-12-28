import type { IRGraphicStyle, IRPaintValue, IRTextBlock } from '@retikz/core';
import type { DataRecord } from '@retikz/data';

import type { IRPlotChannel } from '../../schemas';
import type { ChannelScaleDescriptor, ChannelValueEvaluator } from '../channel';

/** 从当前数据行生成标签文本的运行时回调，不写入 IR */
export type LabelResolver = (row: DataRecord) => string;

/** 自定义锚点 id 生成器可读取的图元与数据行上下文 */
export type AnchorIdGeneratorContext = {
  /** 作者提供的 Plot 身份 */
  plotId?: string;
  /** 作者提供的当前 mark 身份 */
  markId?: string;
  /** 当前 mark 在声明列表中的索引 */
  markIndex: number;
  /** 当前锚点命名规则使用的前缀 */
  prefix: string;
  /** 同一数据目标中需要区分的锚点角色 */
  role?: string;
};

/** 按图元和数据行生成稳定锚点 id 的扩展函数 */
export type AnchorIdGenerator = (instance: MarkInstance, context: AnchorIdGeneratorContext) => string;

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

/**
 * 一个 mark 解析后可供位置调整、自动留白、图例与下沉共用的纯语义通道集合
 * @description `values` 统一存放所有已解析图元级通道的逐行求值器（含语义通道与可投递通道）；
 *   `text` 与 `labelTexts` 独立保存内置文本与附属标签内容求值器，避免与自定义通道名碰撞；
 *   `scopeStyle` 存放解析期确定的未编码共享静态样式默认值；
 *   `defaultColor` 存放当前图层未绑定颜色时的默认系列色
 */
export type MarkChannels = {
  /** 当前图层未绑定颜色时的默认系列色 */
  defaultColor?: string;
  /** 解析期确定的未编码共享静态样式默认值，供图层下沉提升至 `IRScope.defaults.style` */
  scopeStyle?: IRGraphicStyle;
  /** 点图元主文本的逐行内容求值器（含 `encodings.text`、`properties.text` 与运行时 `resolveLabel`） */
  text?: ChannelValueEvaluator<IRTextBlock>;
  /** 按原始标签索引保存的附属标签文本求值器 */
  labelTexts?: Readonly<Record<number, ChannelValueEvaluator<IRTextBlock>>>;
  /** 按通道名称索引的逐行视觉值求值函数 */
  values?: Readonly<
    {
      color?: ChannelValueEvaluator<string>;
      fill?: ChannelValueEvaluator<IRPaintValue>;
      stroke?: ChannelValueEvaluator<IRPaintValue>;
      size?: ChannelValueEvaluator<number>;
      strokeWidth?: ChannelValueEvaluator<number>;
      'ribbon.width'?: ChannelValueEvaluator<number>;
      'ribbon.endWidth'?: ChannelValueEvaluator<number>;
    } & Record<string, ChannelValueEvaluator | undefined>
  >;
  /** 与实际通道映射同源的图例尺度描述 */
  descriptors?: ReadonlyArray<ChannelScaleDescriptor>;
};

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
