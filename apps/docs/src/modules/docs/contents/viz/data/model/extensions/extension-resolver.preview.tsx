import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { DataTransformComparison } from '@/modules/docs/components/data-transform-comparison';

import { extensionResolverResultOf, quarterlyRows } from './extension-resolver.data';
import { extensionResolverI18n } from './extension-resolver.i18n';

/** 运行时字段解析预览的语言输入 */
export type ExtensionResolverPreviewProps = { lang?: Lang };

/** 对比原始季度字符串与运行时解析器生成的 UTC 时间戳 */
export const ExtensionResolverPreview: FC<ExtensionResolverPreviewProps> = props => {
  const { lang = 'zh' } = props;
  const i18n = extensionResolverI18n[lang];
  const result = extensionResolverResultOf();
  const columns = ['quarter', 'revenue'].map(field => ({ id: field, field, header: field }));

  return (
    <DataTransformComparison
      source={{
        dataReference: 'extension-resolver-source',
        rows: quarterlyRows,
        columns,
        caption: i18n.sourceCaption,
        columnWidth: 114,
        highlight: { columnIds: ['quarter'] },
      }}
      result={{
        dataReference: 'extension-resolver-result',
        rows: result,
        columns,
        caption: i18n.resultCaption,
        columnWidth: 114,
        highlight: { columnIds: ['quarter'] },
      }}
      host="applyFieldResolver"
      operation="resolveField"
      context="quarter → temporal"
    />
  );
};
