import type { BuiltinDataScale, FieldMeasurementType, IRDataScalarValue } from '@retikz/data';
import { isBuiltinDataScale } from '@retikz/data';
import type { ValueOf } from '@retikz/foundation';
import type { NumericRange } from '@retikz/math';

import type { IRPlotScale, IRPlotScaleOperation } from '../../schemas';
import type { LegendForm } from '../../shared';

/** position scale 的拓扑连续性 */
export const PositionScaleContinuity = {
  /** 相邻值之间存在可解释的中间位置 */
  Continuous: 'continuous',
  /** 只定义独立类别位置 */
  Discrete: 'discrete',
} as const;

/** position scale 拓扑连续性值 */
export type PositionScaleContinuity = ValueOf<typeof PositionScaleContinuity>;

/** 刻度值 + 标签集（axis 与同维 grid 复用同一份） */
export type TickSet = {
  /** 按显示顺序排列的刻度原始值 */
  values: Array<IRDataScalarValue>;
  /** 与 values 逐项对应的格式化标签 */
  labels: Array<string>;
};

/** 数学映射在位置坐标轴上被消费时的几何与刻度策略 */
export type PositionScalePolicy = {
  /** 映射在位置空间中的连续性 */
  continuity: PositionScaleContinuity;
  /** 是否允许 interval 或闭合面积使用零基线 */
  allowsBaseline: boolean;
  /** 轴刻度的测量类型 */
  tickKind?: FieldMeasurementType;
  /** 在半径平方空间处理留白 */
  padding?: 'radial';
};

/**
 * 归一化位置比例尺接口，使连续、带状与点比例尺对坐标投影和引导组件暴露统一形态
 * @description 统一封装带宽、离散步长与刻度生成；连续比例尺与点比例尺的 `bandwidth` 恒为 `0`
 */
export type PositionScale = {
  /** 将数据值映射为角色输出坐标（连续比例尺直接映射，band 取带宽中心，point 取点位）；非法值返回 `NaN` */
  coordinate: (value: unknown) => number;
  /** 返回当前输入定义域；连续比例尺返回 `[min, max]`，分类比例尺返回类别序列 */
  domain: () => ReadonlyArray<IRDataScalarValue>;
  /** 分类带宽（连续或点比例尺为 `0`，带状比例尺为单个类别宽度）；反映最新 `setRange` 结果 */
  readonly bandwidth: number;
  /** 当前值域下的离散刻度步长；连续比例尺为 `0` */
  readonly step: number;
  /** 位置比例尺拓扑连续性（`discrete` 或 `continuous`）；手写自定义桩省略时按 `bandwidth > 0` 推导 */
  readonly continuity?: PositionScaleContinuity;
  /** 生成刻度值与格式化标签；连续映射生成数值或时间刻度，分类映射为每个类别生成一个刻度 */
  ticks: (count?: number) => TickSet;
  /** 供引导组件格式化标签使用的刻度测量类型；自定义比例尺可省略以保留原刻度标签 */
  tickKind?: FieldMeasurementType;
  /** 返回当前实际生效的输出范围 `[start, end]`（已应用 `reverse`） */
  range: () => NumericRange;
  /** 按逻辑布局范围 `[start, end]` 更新比例尺输出范围；若比例尺启用 `reverse` 则内部自动翻转 */
  setRange: (range: NumericRange) => void;
};

/**
 * 通道比例尺解析上下文，供自定义非位置比例尺转换原始字段值并查找命名配色
 * @description `values` 参数保持原始字段值，由具体比例尺定义按 `fieldType` 选择转换方式
 */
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

/**
 * 通道比例尺解析结果，同时供图元着色与图例呈现读取，保证两者同源
 */
export type ChannelScaleResolution = {
  /** 将原始字段值映射为颜色字符串；无效输入返回 `undefined` 以回退默认颜色 */
  map: (value: unknown) => string | undefined;
  /** 图例呈现形态：`ramp` 表示连续色带，`swatch` 表示离散色块 */
  legendForm: typeof LegendForm.Ramp | typeof LegendForm.Swatch;
  /** 映射定义域：连续色带为 `[lo, hi]`，序数比例尺为类别列表，分箱比例尺以 `edges` 为准 */
  domain: ReadonlyArray<IRDataScalarValue>;
  /** 离散档位颜色或连续色带端点颜色 */
  range: ReadonlyArray<string>;
  /** 分箱比例尺（`quantize`、`threshold`、`quantile`）的内部切分边界；其他类型省略 */
  edges?: Array<number>;
  /** 比例尺类型标识 */
  scaleType: string;
};

/**
 * 判断比例尺操作是否为内置比例尺类型
 * @param operation 待判断的比例尺操作配置
 * @returns 当 `operation.type` 属于内置比例尺类型时返回 `true`
 */
export const isBuiltinScaleOperation = (operation: IRPlotScaleOperation): operation is IRPlotScale =>
  isBuiltinDataScale(operation.type);

/** 判断比例尺操作的类型是否满足给定内置映射族守卫，并将操作对象窄化至对应内置分支 */
export const isScaleOperationOf = <TType extends BuiltinDataScale>(
  operation: IRPlotScaleOperation,
  guard: (type: string) => type is TType,
): operation is Extract<IRPlotScale, { type: TType }> => guard(operation.type);
