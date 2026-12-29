import type { CssColorValue, IRGraphicStyle, IRPaintValue, IRTextBlock } from '@retikz/core';
import type { DataRecord } from '@retikz/data';

import type { ChannelScaleDescriptor, ChannelValueEvaluator } from './channel';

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
  defaultColor?: CssColorValue;
  /** 解析期确定的未编码共享静态样式默认值，供图层下沉提升至 `IRScope.defaults.style` */
  scopeStyle?: IRGraphicStyle;
  /** 点图元主文本的逐行内容求值器（含 `encodings.text`、`properties.text` 与运行时 `resolveLabel`） */
  text?: ChannelValueEvaluator<IRTextBlock>;
  /** 按原始标签索引保存的附属标签文本求值器 */
  labelTexts?: Readonly<Record<number, ChannelValueEvaluator<IRTextBlock>>>;
  /** 按通道名称索引的逐行视觉值求值函数 */
  values?: Readonly<
    {
      color?: ChannelValueEvaluator<CssColorValue>;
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
