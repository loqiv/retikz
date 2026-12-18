import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { DataTransformComparison } from '@/modules/docs/components/data-transform-comparison';

import { versionOrderDomainOf, versionRows } from './version-order.data';
import { versionOrderI18n } from './version-order.i18n';

/** 运行时选择具名分类顺序与语言 */
export type VersionOrderPreviewProps = { order: string; lang?: Lang };

/** 内置与自定义比较器通过同一个 resolveCategoryDomain 入口消费 */
export const VersionOrderPreview: FC<VersionOrderPreviewProps> = props => {
  const { order, lang = 'zh' } = props;
  const i18n = versionOrderI18n[lang];
  const domain = versionOrderDomainOf(order);
  const domainRows = domain.map((version, index) => ({ index: index + 1, version }));

  return (
    <DataTransformComparison
      source={{
        dataReference: 'version-order-source',
        rows: versionRows,
        columns: ['version', 'value'].map(field => ({ id: field, field, header: field })),
        caption: i18n.sourceCaption,
        columnWidth: 78,
        highlight: { columnIds: ['version'] },
      }}
      result={{
        dataReference: 'version-order-domain',
        rows: domainRows,
        columns: ['index', 'version'].map(field => ({ id: field, field, header: field })),
        caption: i18n.resultCaption,
        columnWidth: 78,
        highlight: { columnIds: ['index', 'version'] },
      }}
      host="resolveCategoryDomain"
      operation={order === 'labelLength' ? 'custom' : 'order'}
      context={order}
    />
  );
};
