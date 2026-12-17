import type { DataRecord } from '@retikz/data';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { DataTransformComparison } from '@/modules/docs/components/data-transform-comparison';

import type { ValueParsingValues } from './value-parsing.data';
import { valueParsingInputOf, valueParsingResultOf } from './value-parsing.data';
import { valueParsingI18n } from './value-parsing.i18n';

/** 保留 Date 与字符串引号，让原始存储形态一目了然 */
const formatRawCell = (value: unknown): string => {
  if (value instanceof Date) return `Date(${value.toISOString().slice(0, 10)})`;
  if (typeof value === 'string') return `'${value}'`;
  return String(value);
};

/** 值解析预览的控件与语言输入 */
export type ValueParsingPreviewProps = ValueParsingValues & { lang?: Lang };

/** 对比原始混合存储值与归一化后的时间戳和有限数字 */
export const ValueParsingPreview: FC<ValueParsingPreviewProps> = props => {
  const { lang = 'zh', ...values } = props;
  const i18n = valueParsingI18n[lang];
  const { rows } = valueParsingInputOf(values);
  const result = valueParsingResultOf(values);
  const displaySourceRows: Array<DataRecord> = rows.map(row => ({
    month: formatRawCell(row.month),
    revenue: formatRawCell(row.revenue),
  }));
  const fields = ['month', 'revenue'];

  return (
    <DataTransformComparison
      source={{
        dataReference: 'value-parsing-input',
        rows: displaySourceRows,
        columns: fields.map(field => ({ id: field, field, header: field })),
        caption: i18n.sourceCaption,
        columnWidth: 124,
        highlight: { columnIds: fields },
      }}
      result={{
        dataReference: 'value-parsing-output',
        rows: result,
        columns: fields.map(field => ({ id: field, field, header: field })),
        caption: i18n.resultCaption,
        columnWidth: 114,
        highlight: { columnIds: fields },
      }}
      host="resolveDataRows"
      operation={values.inputShape === 'report' ? 'format' : 'coerce'}
      context={values.inputShape === 'report' ? 'slashDate · percent' : 'temporal · continuous'}
    />
  );
};
