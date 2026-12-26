import type { DataRecord } from '@retikz/data';
import { isInvalidNormalizedField } from '@retikz/data';

import type { PlotWarningReporter } from '../../contract';
import { PlotWarningCode } from '../../contract';

/** 统一归类并上报单行通道值缺测或非法告警（未启用对应类型时零分配短路） */
export const reportChannelRowFailure = (
  diagnostics: PlotWarningReporter | undefined,
  {
    channel,
    field,
    labelIndex,
    row,
    raw,
  }: {
    channel: string;
    field?: string;
    labelIndex?: number;
    row: DataRecord;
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
    message: isMissing
      ? `Channel "${channel}" has missing value${field === undefined ? '' : ` from field "${field}"`}`
      : `Channel "${channel}" has invalid value${field === undefined ? '' : ` from field "${field}"`}`,
  });
};
