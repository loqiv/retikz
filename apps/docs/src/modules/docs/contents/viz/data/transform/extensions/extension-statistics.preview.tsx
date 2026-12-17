import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { DataTransformComparison } from '@/modules/docs/components/data-transform-comparison';

import type { ExtensionStatisticsValues } from './extension-statistics.data';
import { extensionStatisticsResultOf, scoreRows } from './extension-statistics.data';
import { extensionStatisticsI18n } from './extension-statistics.i18n';

/** 自定义算子预览的控件与语言输入 */
export type ExtensionStatisticsPreviewProps = ExtensionStatisticsValues & { lang?: Lang };

/** 在同一份分组数据上切换对比自定义归约器与选择器 */
export const ExtensionStatisticsPreview: FC<ExtensionStatisticsPreviewProps> = props => {
  const { lang = 'zh', ...values } = props;
  const i18n = extensionStatisticsI18n[lang];
  const isSelector = values.operator === 'selector';
  const result = extensionStatisticsResultOf(values);
  const selectedKeys = isSelector ? new Set(result.map(row => `${String(row.group)}:${String(row.score)}`)) : undefined;
  const selectedRowIndices = selectedKeys
    ? scoreRows.flatMap((row, index) =>
        selectedKeys.has(`${String(row.group)}:${String(row.score)}`) ? [index + 1] : [],
      )
    : undefined;

  return (
    <DataTransformComparison
      source={{
        dataReference: 'extension-statistics-source',
        rows: scoreRows,
        columns: ['group', 'score'].map(field => ({ id: field, field, header: field })),
        caption: i18n.sourceCaption,
        columnWidth: 76,
        highlight: isSelector ? { columnIds: ['score'], rowIndices: selectedRowIndices } : { columnIds: ['score'] },
      }}
      result={{
        dataReference: 'extension-statistics-result',
        rows: result,
        columns: (isSelector ? ['group', 'score'] : ['group', 'midpoint']).map(field => ({
          id: field,
          field,
          header: field,
          ...(field === 'midpoint' ? { formatter: { name: 'number' as const, options: { specifier: '.2~f' } } } : {}),
        })),
        caption: isSelector ? i18n.selectorCaption : i18n.reducerCaption,
        columnWidth: 76,
        highlight: { columnIds: [isSelector ? 'score' : 'midpoint'] },
      }}
      host={isSelector ? 'select' : 'summarize'}
      operation={isSelector ? 'closest-to-mean' : 'midpoint'}
      context="groupBy: group"
    />
  );
};
