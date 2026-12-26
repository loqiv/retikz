import type { ValueOf } from '@retikz/foundation';

/** 内置通用标量映射类型 */
export const BuiltinDataScale = {
  /** 连续线性映射 */
  Linear: 'linear',
  /** 对数映射，输入域须同号且不含 `0` */
  Log: 'log',
  /** 幂函数映射，可通过参数指定指数 */
  Pow: 'pow',
  /** 平方根映射（指数为 `0.5` 的幂映射） */
  Sqrt: 'sqrt',
  /** 对称对数映射，支持跨越 `0` 的正负数值域 */
  Symlog: 'symlog',
  /** 面积比例映射，常用于把数值映射到半径范围 */
  Radial: 'radial',
  /** 时间戳线性映射，输入为毫秒时间戳 */
  Time: 'time',
  /** 离散区间映射，把类别映射到等宽区间并提供 `bandwidth` */
  Band: 'band',
  /** 离散点位映射，把类别映射到等距点位置 */
  Point: 'point',
  /** 离散序数映射，按顺序把类别一一对应到输出值列表 */
  Ordinal: 'ordinal',
  /** 等宽分档映射，把连续输入域均分为与输出范围等长的档位 */
  Quantize: 'quantize',
  /** 分位数分档映射，按样本分布把输入划分为等样本量档位 */
  Quantile: 'quantile',
  /** 显式阈值分档映射，按自定义断点把连续输入映射到离散输出 */
  Threshold: 'threshold',
  /** 连续顺序插值映射，把连续域映射到插值器输出（如渐变色） */
  Sequential: 'sequential',
  /** 发散插值映射，围绕中间枢轴把连续域映射到两端对称插值输出 */
  Diverging: 'diverging',
} as const;

/** 内置通用标量映射类型取值 */
export type BuiltinDataScale = ValueOf<typeof BuiltinDataScale>;

/** 内置连续数值标量映射类型集合（含 `time`） */
export const BUILTIN_CONTINUOUS_DATA_SCALES = Object.freeze([
  BuiltinDataScale.Linear,
  BuiltinDataScale.Log,
  BuiltinDataScale.Pow,
  BuiltinDataScale.Sqrt,
  BuiltinDataScale.Symlog,
  BuiltinDataScale.Radial,
  BuiltinDataScale.Time,
] as const);

/** 内置连续数值标量映射类型 */
export type BuiltinContinuousDataScale = (typeof BUILTIN_CONTINUOUS_DATA_SCALES)[number];

/** 内置分类离散标量映射类型集合 */
export const BUILTIN_CATEGORICAL_DATA_SCALES = Object.freeze([
  BuiltinDataScale.Band,
  BuiltinDataScale.Point,
  BuiltinDataScale.Ordinal,
] as const);

/** 内置分类离散标量映射类型 */
export type BuiltinCategoricalDataScale = (typeof BUILTIN_CATEGORICAL_DATA_SCALES)[number];

/** 内置分档标量映射类型集合 */
export const BUILTIN_BINNED_DATA_SCALES = Object.freeze([
  BuiltinDataScale.Quantize,
  BuiltinDataScale.Quantile,
  BuiltinDataScale.Threshold,
] as const);

/** 内置分档标量映射类型 */
export type BuiltinBinnedDataScale = (typeof BUILTIN_BINNED_DATA_SCALES)[number];

/** 内置渐变插值标量映射类型集合 */
export const BUILTIN_GRADIENT_DATA_SCALES = Object.freeze([
  BuiltinDataScale.Sequential,
  BuiltinDataScale.Diverging,
] as const);

/** 内置渐变插值标量映射类型 */
export type BuiltinGradientDataScale = (typeof BUILTIN_GRADIENT_DATA_SCALES)[number];

const BUILTIN_DATA_SCALE_SET: ReadonlySet<string> = new Set<string>(Object.values(BuiltinDataScale));
const BUILTIN_CONTINUOUS_DATA_SCALE_SET: ReadonlySet<string> = new Set<string>(BUILTIN_CONTINUOUS_DATA_SCALES);
const BUILTIN_CATEGORICAL_DATA_SCALE_SET: ReadonlySet<string> = new Set<string>(BUILTIN_CATEGORICAL_DATA_SCALES);
const BUILTIN_BINNED_DATA_SCALE_SET: ReadonlySet<string> = new Set<string>(BUILTIN_BINNED_DATA_SCALES);
const BUILTIN_GRADIENT_DATA_SCALE_SET: ReadonlySet<string> = new Set<string>(BUILTIN_GRADIENT_DATA_SCALES);

/**
 * 判断映射类型名是否为内置通用标量映射
 * @param kind 待判断的映射类型名
 * @returns 当 `kind` 属于 `BuiltinDataScale` 时返回 `true`
 */
export const isBuiltinDataScale = (kind: string): kind is BuiltinDataScale => BUILTIN_DATA_SCALE_SET.has(kind);

/**
 * 判断映射类型名是否为内置连续数值映射（含 `time`）
 * @param kind 待判断的映射类型名
 * @returns 当 `kind` 属于 `BUILTIN_CONTINUOUS_DATA_SCALES` 时返回 `true`
 */
export const isBuiltinContinuousDataScale = (kind: string): kind is BuiltinContinuousDataScale =>
  BUILTIN_CONTINUOUS_DATA_SCALE_SET.has(kind);

/**
 * 判断映射类型名是否为内置分类离散映射
 * @param kind 待判断的映射类型名
 * @returns 当 `kind` 属于 `BUILTIN_CATEGORICAL_DATA_SCALES` 时返回 `true`
 */
export const isBuiltinCategoricalDataScale = (kind: string): kind is BuiltinCategoricalDataScale =>
  BUILTIN_CATEGORICAL_DATA_SCALE_SET.has(kind);

/**
 * 判断映射类型名是否为内置分档映射
 * @param kind 待判断的映射类型名
 * @returns 当 `kind` 属于 `BUILTIN_BINNED_DATA_SCALES` 时返回 `true`
 */
export const isBuiltinBinnedDataScale = (kind: string): kind is BuiltinBinnedDataScale =>
  BUILTIN_BINNED_DATA_SCALE_SET.has(kind);

/**
 * 判断映射类型名是否为内置渐变插值映射
 * @param kind 待判断的映射类型名
 * @returns 当 `kind` 属于 `BUILTIN_GRADIENT_DATA_SCALES` 时返回 `true`
 */
export const isBuiltinGradientDataScale = (kind: string): kind is BuiltinGradientDataScale =>
  BUILTIN_GRADIENT_DATA_SCALE_SET.has(kind);
