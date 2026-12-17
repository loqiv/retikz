import type { Lang } from '@/i18n';
import { definePreviewControls } from '@/modules/docs/preview';
import type { PreviewControlContract } from '@/modules/docs/preview';

import { versionOrderI18n } from './version-order.i18n';

/** 比较内置与自定义分类域顺序的双语控件 */
export const createPreviewControlContract = (lang: Lang = 'zh', defaultOrder = 'naturalAscending') => {
  const i18n = versionOrderI18n[lang];
  return {
    controls: definePreviewControls({
      presentation: 'panel',
      title: i18n.title,
      sections: [
        {
          controls: [
            {
              kind: 'select',
              id: 'order',
              label: i18n.order,
              defaultValue: defaultOrder,
              options: [
                { value: 'appearance', label: i18n.appearance },
                { value: 'ascending', label: i18n.ascending },
                { value: 'descending', label: i18n.descending },
                { value: 'naturalAscending', label: i18n.naturalAscending },
                { value: 'naturalDescending', label: i18n.naturalDescending },
                { value: 'labelLength', label: i18n.length },
              ],
            },
          ],
        },
      ],
    }),
    canonicalValues: { order: defaultOrder },
    relatedApis: ['IRDataFieldDefinition.order', 'defineFieldOrder', 'resolveCategoryDomain'],
  } satisfies PreviewControlContract;
};

/** 无语言上下文时的控件基线 */
export const previewControlContract = createPreviewControlContract();
