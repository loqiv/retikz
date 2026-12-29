import type { ValueOf } from '@retikz/foundation';

/** Plot 运行时数据异常告警类型 */
export const PlotWarningCode = {
  /** 已存在字段在部分数据行取值为 `null` 或 `undefined` */
  MissingChannelValue: 'missing-channel-value',
  /** 数据行值或经比例尺映射后的值不满足通道目标值域契约 */
  InvalidChannelValue: 'invalid-channel-value',
  /** 位置或端点字段值在部分数据行缺测或不可映射，对应数据项按不存在跳过 */
  SkippedPositionDatum: 'skipped-position-datum',
  /** 已绑定自定义视觉或标签通道，但所属图元未配置可消费该通道的外部 `MarkLowerDefinition` 且非当前坐标系 `cellChannels` */
  UnconsumedChannel: 'unconsumed-channel',
} as const;

/** Plot 运行时数据异常告警类型取值 */
export type PlotWarningCode = ValueOf<typeof PlotWarningCode>;

/** 默认启用的告警类型；位置缺测跳过默认静默，可按需加入白名单启用 */
export const DEFAULT_PLOT_WARNINGS: ReadonlyArray<PlotWarningCode> = Object.freeze([
  PlotWarningCode.MissingChannelValue,
  PlotWarningCode.InvalidChannelValue,
  PlotWarningCode.UnconsumedChannel,
]);

/** 按图元、通道与告警类型聚合后的结构化诊断条目（可 JSON 序列化） */
export type PlotWarning = {
  /** 告警类型编码 */
  code: PlotWarningCode;
  /** 所属图元在 Plot `marks` 中的声明索引 */
  markIndex: number;
  /** 图元显式 `id`（若已声明） */
  markId?: string;
  /** 图元类型名称 */
  markType: string;
  /** 触发告警的目标通道名（标签通道为 `label.<target>`） */
  channel: string;
  /** 多标签或单标签的索引（仅标签通道提供） */
  labelIndex?: number;
  /** 关联的数据字段名（若可确定） */
  field?: string;
  /** 该告警的聚合出现次数：行级告警为受影响行数，绑定级告警（如 `unconsumed-channel`）固定为 `1` */
  count: number;
  /** 命中的前若干行在当前图元按分面顺序展平后的 0-based 行索引（升序去重，上限 5 条） */
  sampleRowIndices: ReadonlyArray<number>;
  /** 面向开发者与 AI 的可读摘要 */
  message: string;
};
