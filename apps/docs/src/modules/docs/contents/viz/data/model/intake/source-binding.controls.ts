import type { Lang } from '@/i18n';
import { definePreviewControls } from '@/modules/docs/preview';
import type { PreviewControlContract } from '@/modules/docs/preview';

import { sourceBindingI18n } from './source-binding.i18n';

/** 字段映射示例的双语控件与重置基线 */
export const createPreviewControlContract = (lang: Lang = 'zh') => {
  const i18n = sourceBindingI18n[lang];
  return {
    controls: definePreviewControls({
      presentation: 'panel',
      title: i18n.title,
      sections: [
        {
          controls: [
            {
              kind: 'select',
              id: 'source',
              label: i18n.source,
              defaultValue: 'finance',
              options: [
                { value: 'finance', label: i18n.finance },
                { value: 'nested', label: i18n.nested },
                { value: 'current', label: i18n.current },
              ],
            },
          ],
        },
      ],
    }),
    canonicalValues: { source: 'finance' },
    relatedApis: ['FieldSourcePathMap', 'resolveDataRows'],
  } satisfies PreviewControlContract;
};

/** 缺少语言上下文时采用中文基线 */
export const previewControlContract = createPreviewControlContract();
