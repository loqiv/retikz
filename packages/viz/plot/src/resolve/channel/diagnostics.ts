import type { DataRecord } from '@retikz/data';
import { isInvalidNormalizedField } from '@retikz/data';

import { PlotWarningCode } from '../../contract';

/** 通道解析与图元下沉阶段向诊断收集器上报单行异常的输入 */
export type PlotWarningEvent = {
  /** 告警类型编码 */
  code: PlotWarningCode;
  /** 目标通道名（如 `size`、`label.font.size`、`position`） */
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

/** 统一归类并上报单行通道值缺测或非法告警（未启用对应类型时零分配短路） */
export const reportChannelRowFailure = (
  diagnostics: PlotWarningReporter | undefined,
  {
    channel,
    field,
    labelIndex,
    row,
    rowIndex,
    raw,
  }: {
    channel: string;
    field?: string;
    labelIndex?: number;
    row: DataRecord;
    rowIndex?: number;
    raw: unknown;
  },
): void => {
  if (diagnostics === undefined) return;
  const isMissing =
    (raw === undefined || raw === null) && !(field !== undefined && isInvalidNormalizedField(row, field));
  const code = isMissing ? PlotWarningCode.MissingChannelValue : PlotWarningCode.InvalidChannelValue;
  if (!diagnostics.isEnabled(code)) return;
  diagnostics.report({
    code,
    channel,
    ...(labelIndex === undefined ? {} : { labelIndex }),
    ...(field === undefined ? {} : { field }),
    row,
    ...(rowIndex === undefined ? {} : { rowIndex }),
    message: isMissing
      ? `Channel "${channel}" has missing value${field === undefined ? '' : ` from field "${field}"`}`
      : `Channel "${channel}" has invalid value${field === undefined ? '' : ` from field "${field}"`}`,
  });
};
