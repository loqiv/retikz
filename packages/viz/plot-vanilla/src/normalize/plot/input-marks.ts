import type { IRGraphicStyle } from '@retikz/core';
import type {
  LabelResolver,
  IRPlotPointMark,
  IRPlotPathMark,
  IRPlotLinkMark,
  IRPlotIntervalMark,
  IRPlotMarkNodeLabel,
  IRPlotMarkPathLabel,
  IRPlotLinkStep,
  IRPlotLinkStepTarget,
  IRPlotLinkAppearanceEncoding,
} from '@retikz/plot';
import type { WayDSL, InputPath } from '@retikz/vanilla';

import type { PlotViewBinding } from './input';

/** 字段路径，直接保留为 Source 字符串 */
export type InputPlotFieldName = string;

/** 工厂的视图绑定糖，不进入 Plot Source */
type InputPlotCoordinateScope = PlotViewBinding<'coordinateView' | 'facetId' | 'trackId' | 'xAxisId' | 'yAxisId'>;

/** 数据行标签的运行时解析回调配置 */
export type InputPlotDatumLabel = {
  /** 根据当前数据行动态计算标签文本的运行时函数；启用时图元需配置 `id` */
  resolveLabel?: LabelResolver;
};

/** 点图元的编写输入 */
export type InputPlotPointMark = Omit<IRPlotPointMark, 'type'> & InputPlotCoordinateScope & InputPlotDatumLabel;

/** 路径图元的编写输入（集合型轨迹、曲线、面积与雷达轮廓） */
export type InputPlotPathMark = Omit<IRPlotPathMark, 'type'> & InputPlotCoordinateScope & InputPlotDatumLabel;

/** 连接路径简写沿用 Core 路径算子，位置槽允许 Plot 数据绑定与图元引用 */
export type InputPlotLinkWay = WayDSL<
  IRPlotLinkStepTarget,
  Extract<IRPlotLinkStep, { kind: 'curve' }>['control'],
  Extract<IRPlotLinkStep, { kind: 'axis-line' }>['to']
>;

type PlotLinkAppearanceEncoding = IRPlotLinkAppearanceEncoding & {
  steps?: never;
  from?: never;
  to?: never;
};

/** 不含运行时回调的连接图元编写输入 */
export type InputPlotLinkMarkBase = Omit<IRPlotLinkMark, 'type' | 'encodings'> &
  InputPlotCoordinateScope &
  Pick<InputPath, 'arrow'> &
  (
    | { encodings: IRPlotLinkMark['encodings']; way?: never; children?: never }
    | { way: InputPlotLinkWay; encodings?: PlotLinkAppearanceEncoding; children?: never }
    | { children: Array<IRPlotLinkStep>; encodings?: PlotLinkAppearanceEncoding; way?: never }
  );

/** 连接图元的编写输入；支持通过 `encodings`、`way` 或 `children` 三选一声明几何，并支持箭头简写 */
export type InputPlotLinkMark = InputPlotLinkMarkBase & InputPlotDatumLabel;

/** 区间构造糖保持 Data 变换语义，视觉目标与 Source 使用同一分组 */
export type InputPlotIntervalMark = Omit<IRPlotIntervalMark, 'type'> &
  InputPlotCoordinateScope &
  InputPlotDatumLabel & {
    /** 饼环份额字段，展开为累积区间 */
    angle?: string;
    /** 直方区间起点字段 */
    x0?: string;
    /** 直方区间终点字段 */
    x1?: string;
    /** 比例区间权重字段 */
    width?: string;
    /** 柱方向 */
    direction?: 'vertical' | 'horizontal';
    /** 排布使用的分组字段 */
    group?: string;
    /** 多系列排布方式 */
    arrangement?: 'dodge' | 'stack' | 'normalize-stack';
    /** 堆叠基线算法 */
    stackOffset?: 'zero' | 'normalize' | 'diverging' | 'center' | 'overlap';
    /** 百分比堆叠简写 */
    percent?: boolean;
    /** 堆叠简写 */
    stack?: boolean;
  };

/** 点图元可复用的 Core 节点通道编码与属性 */
export type InputPlotCoreNodeChannels = Pick<InputPlotPointMark, 'encodings' | 'properties'>;
/** 路径图元可复用的 Core 路径通道编码与属性 */
export type InputPlotCorePathChannels = Pick<InputPlotPathMark, 'encodings' | 'properties'>;
/** Plot 图元使用的不透明度输入类型 */
export type InputPlotOpacity = NonNullable<IRGraphicStyle['opacity']>;
/** 节点标签输入：纯字符串或完整节点标签配置 */
export type InputPlotNodeLabel = string | IRPlotMarkNodeLabel;
/** 路径标签输入：纯字符串或完整路径标签配置 */
export type InputPlotPathLabel = string | IRPlotMarkPathLabel;
