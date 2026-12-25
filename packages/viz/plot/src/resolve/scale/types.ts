import type {
  FieldMeasurementType,
  ScaleDefinition,
  ScaleResolveContext as DataScaleResolveContext,
} from '@retikz/data';
import type { NumericRange } from '@retikz/math';

import type { CoordinateDomainPaddingExtents, PositionScale, PositionScalePolicy } from '../../contract';

/** 包内支持不可变范围重建的位置比例尺（不暴露给公开 `PositionScale` 契约） */
export type RebuildablePositionScale = PositionScale &
  Readonly<{
    /** 按逻辑布局范围 `[start, end]` 重建新的不可变位置比例尺，绝不修改当前实例 */
    withRange: (range: NumericRange) => RebuildablePositionScale;
  }>;

/** 通道提交给数学映射的输入与字段语义（包内 `resolve` 共享） */
export type ChannelScaleMappingContext = Partial<DataScaleResolveContext> & {
  /** 消费方已确定的字段语义 */
  fieldType?: FieldMeasurementType;
};

/** 通道颜色比例尺解析上下文（包内 `resolve` 共享） */
export type ChannelScaleResolveContext = {
  /** 绑定字段的测量类型（`continuous`、`temporal`、`categorical` 或 `undefined`） */
  fieldType?: FieldMeasurementType;
  /** 将原始值转换为有限数值；无法转换或非有限时返回 `undefined` */
  toNumber: (value: unknown) => number | undefined;
  /** 将原始值转换为毫秒时间戳；无法解析时返回 `undefined` */
  coerceTimestamp: (value: unknown) => number | undefined;
  /** 按名称解析配色插值器（依次查找内置与自定义配色表）；未注册时抛出异常 */
  resolveColorScheme: (name: string) => (t: number) => string;
  /** 绘图级默认分类调色板，用于序数比例尺省略 `range` 时的默认值 */
  defaultColors?: ReadonlyArray<string>;
  /** 连续顺序色阶的默认配色方案名；显式 `scheme` 或 `range` 优先 */
  defaultSequentialScheme?: string;
  /** 发散色阶的默认配色方案名；显式 `scheme` 或 `range` 优先 */
  defaultDivergingScheme?: string;
};

/** 在参数空间中可由两端留白重建的位置映射 */
export type DomainPaddingScale = {
  /** 不钳位的基准域归一化映射，非法值返回 NaN */
  normalize: (value: unknown) => number;
  /** 输出位置到归一化参数；省略表示对 range 仿射，径向面积映射使用平方参数 */
  parameter?: (position: number, range: NumericRange) => number;
  /** 两端留白以归一化参数空间的比例表示，创建最终不可变位置 scale */
  createScale: (padding: CoordinateDomainPaddingExtents, range: NumericRange) => RebuildablePositionScale;
};

/** Scale 解析所需的注册表与位置策略上下文 */
export type ScaleResolveContext = {
  /** 自定义数学映射在位置坐标轴上的消费策略（按比例尺类型名称索引） */
  positionScalePolicies?: Readonly<Record<string, PositionScalePolicy>>;
  /** 当前 lowering 使用的完整 scale registry */
  registry: ReadonlyMap<string, ScaleDefinition>;
};
