import type { DataRecord } from '@retikz/data';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { DataTransformComparison } from '@/modules/docs/components/data-transform-comparison';

import type { ValidationPolicyValues } from './validation-policy.data';
import { runValidationPolicy, validationRowsOf } from './validation-policy.data';
import { validationPolicyI18n } from './validation-policy.i18n';

/** 显式展示 null、undefined 与非法字符串，便于观察坏值流向 */
const formatValidationCell = (value: unknown): string => {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'string') return `'${value}'`;
  return String(value);
};

/** 校验策略预览的控件与语言输入 */
export type ValidationPolicyPreviewProps = ValidationPolicyValues & { lang?: Lang };

/** 对比原始数据与真实校验/归一化结果，抛错时展示实际 RetikzDataError 信息 */
export const ValidationPolicyPreview: FC<ValidationPolicyPreviewProps> = props => {
  const { lang = 'zh', ...values } = props;
  const i18n = validationPolicyI18n[lang];
  const rawRows = validationRowsOf(values.dataset);
  const badRowIndices = rawRows.flatMap((row, index) =>
    typeof row.revenue === 'number' && Number.isFinite(row.revenue) ? [] : [index + 1],
  );
  const displaySourceRows: Array<DataRecord> = rawRows.map(row => ({
    month: row.month,
    revenue: formatValidationCell(row.revenue),
  }));

  let resultRows: Array<DataRecord> = [];
  let errorMessage: string | null = null;
  try {
    resultRows = runValidationPolicy(values).map(row => ({
      month: row.month,
      revenue: row.revenue === undefined ? 'undefined' : row.revenue,
    }));
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : String(error);
  }

  const host =
    values.policy === 'sample'
      ? 'assertBoundData'
      : values.policy === 'error'
        ? 'assertAllValuesValid'
        : 'resolveDataRows';
  const context =
    values.policy === 'sample' ? i18n.sampleContext : values.policy === 'error' ? i18n.strictContext : i18n.skipContext;
  const columns = ['month', 'revenue'].map(field => ({ id: field, field, header: field }));

  return (
    <div className="flex flex-col items-center gap-2">
      <DataTransformComparison
        source={{
          dataReference: 'validation-source',
          rows: displaySourceRows,
          columns,
          caption: i18n.sourceCaption,
          columnWidth: 88,
          highlight: { columnIds: ['revenue'], rowIndices: badRowIndices },
        }}
        result={{
          dataReference: 'validation-result',
          rows: resultRows,
          columns,
          caption: i18n.resultCaption,
          columnWidth: 88,
          highlight: { columnIds: ['revenue'] },
        }}
        host={host}
        operation={values.policy}
        context={context}
        emptyLabel={errorMessage !== null ? i18n.rejected : undefined}
      />
      {errorMessage !== null && (
        <div className="w-full max-w-xl rounded-md border border-destructive/40 bg-destructive/5 px-3 py-1.5 text-xs text-destructive">
          <span className="font-medium">{i18n.errorPrefix}:</span> {errorMessage}
        </div>
      )}
    </div>
  );
};
