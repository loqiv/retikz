import type { DataRecord } from '@retikz/data';
import type { ValueOf } from '@retikz/foundation';

/** Plot 运行时数据异常告警类型 */
export const PlotWarningCode = {
  /** 已存在字段在部分数据行取值为 `null` 或 `undefined` */
  MissingChannelValue: 'missing-channel-value',
  /** 数据行值或经比例尺映射后的值不满足通道目标值域契约 */
  InvalidChannelValue: 'invalid-channel-value',
  /** 数据行通道值与固定宿主配置组合触发宿主约束冲突 */
  ChannelHostConstraint: 'channel-host-constraint',
  /** 位置或端点字段值在部分数据行缺测或不可映射，对应数据项按不存在跳过 */
  SkippedPositionDatum: 'skipped-position-datum',
} as const;

/** Plot 运行时数据异常告警类型取值 */
export type PlotWarningCode = ValueOf<typeof PlotWarningCode>;

/** 默认启用的告警类型；宿主约束冲突与位置缺测跳过默认静默，可按需加入白名单启用 */
export const DEFAULT_PLOT_WARNINGS: ReadonlyArray<PlotWarningCode> = [
  PlotWarningCode.MissingChannelValue,
  PlotWarningCode.InvalidChannelValue,
];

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
  /** 命中该告警的总行数 */
  count: number;
  /** 命中的前若干行在当前图元按分面顺序展平后的 0-based 行索引（升序去重，上限 5 条） */
  sampleRowIndices: ReadonlyArray<number>;
  /** 面向开发者与 AI 的可读摘要 */
  message: string;
};

/** 通道解析与图元下沉阶段向诊断收集器上报单行异常的输入 */
export type PlotWarningEvent = {
  /** 告警类型编码 */
  code: PlotWarningCode;
  /** 目标通道名（如 `size`、`label.font.family`、`position`） */
  channel: string;
  /** 标签索引（仅标签通道） */
  labelIndex?: number;
  /** 关联的数据字段名 */
  field?: string;
  /** 触发异常的数据行对象（用于跨多阶段去重与定位展平行索引） */
  row?: DataRecord;
  /** 显式 0-based 展平行索引（当无法通过 `row` 反查时提供） */
  rowIndex?: number;
  /** 可读错误摘要模板 */
  message: string;
};

/** 面向通道与图元下沉层的窄诊断上报接口；未启用对应告警类型时应短路无分配 */
export type PlotWarningReporter = {
  /** 判断指定告警类型是否在本次运行的启用白名单中 */
  isEnabled: (code: PlotWarningCode) => boolean;
  /** 记录一条行级告警事件（未启用类型直接忽略） */
  report: (event: PlotWarningEvent) => void;
};
