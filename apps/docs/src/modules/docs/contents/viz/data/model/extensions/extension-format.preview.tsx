import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { DataTransformComparison } from '@/modules/docs/components/data-transform-comparison';

import { extensionFormatResultOf, thousandsRows } from './extension-format.data';
import { extensionFormatI18n } from './extension-format.i18n';

/** 自定义格式预览的语言输入 */
export type ExtensionFormatPreviewProps = { lang?: Lang };

/** 对比原始 K 缩写字符串与注册格式解析后的连续数值 */
export const ExtensionFormatPreview: FC<ExtensionFormatPreviewProps> = props => {
  const { lang = 'zh' } = props;
  const i18n = extensionFormatI18n[lang];
  const result = extensionFormatResultOf();
  const columns = ['month', 'revenue'].map(field => ({ id: field, field, header: field }));

  return (
    <DataTransformComparison
      source={{
        dataReference: 'extension-format-source',
        rows: thousandsRows,
        columns,
        caption: i18n.sourceCaption,
        columnWidth: 114,
        highlight: { columnIds: ['revenue'] },
      }}
      result={{
        dataReference: 'extension-format-result',
        rows: result,
        columns,
        caption: i18n.resultCaption,
        columnWidth: 114,
        highlight: { columnIds: ['revenue'] },
      }}
      host="collectFormatFields"
      operation="thousands"
      context="defineFieldFormat"
    />
  );
};
