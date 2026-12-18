import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { DataTransformComparison } from '@/modules/docs/components/data-transform-comparison';

import type { DataModelOrderValues } from './data-model-order.data';
import { dataModelOrderDomainOf, sizeSales } from './data-model-order.data';
import { dataModelOrderI18n } from './data-model-order.i18n';

/** 分类顺序预览的控件与语言输入 */
export type DataModelOrderPreviewProps = DataModelOrderValues & { lang?: Lang };

/** 对比原始数据行与 resolveCategoryDomain 输出的分类域 */
export const DataModelOrderPreview: FC<DataModelOrderPreviewProps> = props => {
  const { lang = 'zh', ...values } = props;
  const i18n = dataModelOrderI18n[lang];
  const domain = dataModelOrderDomainOf(values);
  const domainRows = domain.map((size, index) => ({ index: index + 1, size }));

  return (
    <DataTransformComparison
      source={{
        dataReference: 'category-order-source',
        rows: sizeSales,
        columns: ['size', 'value'].map(field => ({ id: field, field, header: field })),
        caption: i18n.sourceCaption,
        columnWidth: 74,
        highlight: { columnIds: ['size'] },
      }}
      result={{
        dataReference: 'category-order-domain',
        rows: domainRows,
        columns: ['index', 'size'].map(field => ({ id: field, field, header: field })),
        caption: i18n.resultCaption,
        columnWidth: 74,
        highlight: { columnIds: ['index', 'size'] },
      }}
      host="resolveCategoryDomain"
      operation={values.orderMode === 'business' ? 'array' : 'order'}
      context={values.orderMode === 'business' ? 'S → M → L → XL' : values.orderMode}
    />
  );
};
