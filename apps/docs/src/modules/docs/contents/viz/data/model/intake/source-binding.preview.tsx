import type { DataRecord } from '@retikz/data';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { DataTransformComparison } from '@/modules/docs/components/data-transform-comparison';

import type { SourceBindingValues } from './source-binding.data';
import { sourceBindingInputOf, sourceBindingResultOf } from './source-binding.data';
import { sourceBindingI18n } from './source-binding.i18n';

/** 将嵌套对象格式化为单行字面量，便于展示点分路径下钻 */
const formatNestedSourceRows = (rows: Array<DataRecord>): Array<DataRecord> =>
  rows.map(row => {
    const pricing = row.pricing as { amount: number };
    return { month: row.month, pricing: `{ amount: ${pricing.amount} }` };
  });

/** 字段映射预览的控件与语言输入 */
export type SourceBindingPreviewProps = SourceBindingValues & { lang?: Lang };

/** 对比顶层异名、点分嵌套路径与同名直读三种接入方式 */
export const SourceBindingPreview: FC<SourceBindingPreviewProps> = props => {
  const { lang = 'zh', ...values } = props;
  const i18n = sourceBindingI18n[lang];
  const { rows, fieldMap } = sourceBindingInputOf(values);
  const result = sourceBindingResultOf(values);
  const isNested = values.source === 'nested';
  const isFinance = values.source !== 'nested' && values.source !== 'current';

  const sourceRows = isNested ? formatNestedSourceRows(rows) : rows;
  const sourceFields = isFinance ? ['period', 'amount'] : isNested ? ['month', 'pricing'] : ['month', 'revenue'];
  const sourceHighlight = isNested ? ['pricing'] : sourceFields;
  const resultFields = ['month', 'revenue'];
  const resultHighlight = isNested ? ['revenue'] : resultFields;
  const context = isFinance ? i18n.mappedFields : isNested ? 'pricing.amount' : i18n.sameNames;

  return (
    <DataTransformComparison
      source={{
        dataReference: 'source-binding-input',
        rows: sourceRows,
        columns: sourceFields.map(field => ({ id: field, field, header: field })),
        caption: i18n.sourceCaption,
        columnWidth: 118,
        highlight: { columnIds: sourceHighlight },
      }}
      result={{
        dataReference: 'source-binding-output',
        rows: result,
        columns: resultFields.map(field => ({ id: field, field, header: field })),
        caption: i18n.resultCaption,
        columnWidth: 114,
        highlight: { columnIds: resultHighlight },
      }}
      host="resolveDataRows"
      operation={fieldMap ? 'fieldMap' : 'identity'}
      context={context}
    />
  );
};
