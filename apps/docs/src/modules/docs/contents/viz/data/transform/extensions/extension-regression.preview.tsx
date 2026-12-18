import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { DataTransformComparison } from '@/modules/docs/components/data-transform-comparison';

import type { ExtensionRegressionValues } from './extension-regression.data';
import { originPredictionsOf, originSamplesOf } from './extension-regression.data';
import { extensionRegressionI18n } from './extension-regression.i18n';

/** 控件与语言输入 */
export type ExtensionRegressionPreviewProps = ExtensionRegressionValues & { lang?: Lang };

/** 对比原始观测与 smooth 采样的过原点预测行（trendX = 0 时 trendY 恒为 0） */
export const ExtensionRegressionPreview: FC<ExtensionRegressionPreviewProps> = props => {
  const { lang = 'zh', offset } = props;
  const i18n = extensionRegressionI18n[lang];
  const rows = originSamplesOf(offset);
  const result = originPredictionsOf(offset);

  return (
    <DataTransformComparison
      source={{
        dataReference: 'extension-regression-source',
        rows,
        columns: ['x', 'y'].map(field => ({ id: field, field, header: field })),
        caption: i18n.source,
        columnWidth: 74,
        highlight: { columnIds: ['x', 'y'] },
      }}
      result={{
        dataReference: 'extension-regression-result',
        rows: result,
        columns: ['trendX', 'trendY'].map(field => ({
          id: field,
          field,
          header: field,
          formatter: { name: 'number', options: { specifier: '.2~f' } },
        })),
        caption: i18n.result,
        columnWidth: 78,
        highlight: { columnIds: ['trendX', 'trendY'] },
      }}
      host="smooth"
      operation="through-origin"
      context="extent: [0, 6]"
    />
  );
};
