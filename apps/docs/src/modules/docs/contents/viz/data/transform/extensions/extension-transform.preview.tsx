import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { DataTransformComparison } from '@/modules/docs/components/data-transform-comparison';

import type { ExtensionTransformValues } from './extension-transform.data';
import { customTransformRows, scaleFieldResultOf } from './extension-transform.data';
import { extensionTransformI18n } from './extension-transform.i18n';

/** 自定义变换预览的控件与语言输入 */
export type ExtensionTransformPreviewProps = ExtensionTransformValues & { lang?: Lang };

/** 对比原始坐标与自定义 scale-field 变换派生的 scaledX 列 */
export const ExtensionTransformPreview: FC<ExtensionTransformPreviewProps> = props => {
  const { lang = 'zh', ...values } = props;
  const i18n = extensionTransformI18n[lang];
  const result = scaleFieldResultOf(values);

  return (
    <DataTransformComparison
      source={{
        dataReference: 'extension-transform-source',
        rows: customTransformRows,
        columns: ['x', 'y'].map(field => ({ id: field, field, header: field })),
        caption: i18n.sourceCaption,
        columnWidth: 74,
        highlight: { columnIds: ['x'] },
      }}
      result={{
        dataReference: 'extension-transform-result',
        rows: result,
        columns: ['x', 'y', 'scaledX'].map(field => ({
          id: field,
          field,
          header: field,
          ...(field === 'scaledX' ? { formatter: { name: 'number' as const, options: { specifier: '.2~f' } } } : {}),
        })),
        caption: i18n.resultCaption,
        columnWidth: 74,
        highlight: { columnIds: ['scaledX'] },
      }}
      host="applyDataTransforms"
      operation="scale-field"
      context={`factor: ${values.factor}`}
    />
  );
};
