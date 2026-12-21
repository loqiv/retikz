import type { IRChild } from '@retikz/core';
import type { Vector2 } from '@retikz/math';
import type { ZodType } from 'zod';

import type {
  MarkLoweringContext,
  LabelHost,
  ChannelDefinitionKind,
  PlotFieldCollector,
  MarkChannels,
  CoordinateCell,
  CoordinateFrame,
  MarkDomainPaddingCapability,
  MarkPlacementTarget,
  MarkInstance,
  InputMarkInstance,
  IntervalContext,
} from '../../contract';
import type { IRPlotMark } from '../../schemas';

/** 内置图元的编译行为定义，承载字段收集、几何能力与下沉行为；仅 provider 内部使用，行为函数不进 IR */
export type MarkDefinition<T extends IRPlotMark = IRPlotMark> = {
  /** 完整 mark operation schema；对应内置图元的静态 schema */
  schema: ZodType<T>;
  /** 收集该 mark 额外引用的用户源字段；通用 encoding / label 字段由 data 层统一处理 */
  collectFields?: (mark: T, fields: PlotFieldCollector) => void;
  /** 附属标签的 Core 宿主；有标签样式编码时必须声明 */
  labelHost?: LabelHost;
  /** 声明该 mark 可消费的通道交付面，供 channel registry 仅解析实际下沉的通道定义 */
  channelKinds?: (mark: T) => ReadonlySet<ChannelDefinitionKind>;
  /** 区间类 mark：某行 → 正交 Cell（interval 用；非区间类省略） */
  buildCell?: (mark: T, instance: MarkInstance, frame: CoordinateFrame, ctx?: IntervalContext) => CoordinateCell | null;
  /** 可选 Mark Placement 能力；只有显式声明的 Mark 才能消费 `placement` */
  placement?: {
    /** 按稳定顺序枚举可调整的位置目标 */
    targets: (mark: T, instances: InputMarkInstance, frame: CoordinateFrame) => Array<MarkPlacementTarget>;
    /** 目标沿指定屏幕单位法向的 glyph extent；无法证明时返回 undefined */
    normalExtent?: (
      mark: T,
      target: MarkPlacementTarget,
      unitNormal: Readonly<Vector2>,
      channels: MarkChannels,
    ) => number | undefined;
  };
  /** 逐点域留白目标，与 placement 及 renderer 无关 */
  domainPadding?: MarkDomainPaddingCapability<T>;
  /** 下沉到 core IR 图层（无可绘制图元返回 null；不支持的 mark × coordinate 由实现 fail-loud） */
  lower: (
    mark: T,
    instances: InputMarkInstance,
    frame: CoordinateFrame,
    channels: MarkChannels,
    ctx?: MarkLoweringContext,
  ) => IRChild | null;
};

/** registry 内部存放异构 mark 子类型定义的宽类型；调用前按 type 取出，行为函数入参以 never 防误调 */
export type AnyMarkDefinition = {
  /** 注册后按具体 operation 调用的域留白能力 */
  domainPadding?: MarkDomainPaddingCapability<never>;
  /** 不同 definition 的 schema 泛型不同，内部行为表只消费运行时 parse */
  schema: ZodType;
  /** 内部宽类型占位；按 type 取出后调用方已知具体 mark */
  collectFields?: (mark: never, fields: PlotFieldCollector) => void;
  /** 附属标签的 Core 宿主；有标签样式编码时必须声明 */
  labelHost?: LabelHost;
  /** 内部宽类型占位；语义同 MarkDefinition.channelKinds，供 registry 按 type 分发后调用 */
  channelKinds?: (mark: never) => ReadonlySet<ChannelDefinitionKind>;
  /** 内部宽类型占位；按 type 取出后调用方已知具体 mark */
  buildCell?: (
    mark: never,
    instance: MarkInstance,
    frame: CoordinateFrame,
    ctx?: IntervalContext,
  ) => CoordinateCell | null;
  /** 内部宽类型占位；语义同 MarkDefinition.placement */
  placement?: {
    /** 从有效数据行提取具有稳定键和角色值的待定位目标 */
    targets: (mark: never, instances: InputMarkInstance, frame: CoordinateFrame) => Array<MarkPlacementTarget>;
    /** 计算目标沿给定单位法向的视觉外延，无法确定时返回 undefined */
    normalExtent?: (
      mark: never,
      target: MarkPlacementTarget,
      unitNormal: Readonly<Vector2>,
      channels: MarkChannels,
    ) => number | undefined;
  };
  /** 内部宽类型占位；按 type 取出后调用方已知具体 mark */
  lower: (
    mark: never,
    instances: InputMarkInstance,
    frame: CoordinateFrame,
    channels: MarkChannels,
    ctx?: MarkLoweringContext,
  ) => IRChild | null;
};
