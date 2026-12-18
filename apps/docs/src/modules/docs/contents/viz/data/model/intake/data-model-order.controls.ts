import type { Lang } from '@/i18n';
import { definePreviewControls } from '@/modules/docs/preview';
import type { PreviewControlContract } from '@/modules/docs/preview';

import { dataModelOrderI18n } from './data-model-order.i18n';

/** 分类顺序示例的双语控件与重置基线 */
export const createPreviewControlContract = (lang: Lang = 'zh') => {
  const i18n = dataModelOrderI18n[lang];
  return {
    controls: definePreviewControls({
      presentation: 'panel',
      title: i18n.title,
      sections: [
        {
          controls: [
            {
              kind: 'select',
              id: 'orderMode',
              label: i18n.order,
              defaultValue: 'appearance',
              options: [
                { value: 'appearance', label: i18n.appearance },
                { value: 'ascending', label: i18n.ascending },
                { value: 'descending', label: i18n.descending },
                { value: 'business', label: i18n.business },
              ],
            },
          ],
        },
      ],
    }),
    canonicalValues: { orderMode: 'appearance' },
    relatedApis: ['IRDataFieldDefinition.order', 'resolveCategoryDomain'],
  } satisfies PreviewControlContract;
};

/** 缺少语言上下文时采用中文基线 */
export const previewControlContract = createPreviewControlContract();
