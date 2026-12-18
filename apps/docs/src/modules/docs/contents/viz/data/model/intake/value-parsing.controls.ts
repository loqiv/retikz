import type { Lang } from '@/i18n';
import { definePreviewControls } from '@/modules/docs/preview';
import type { PreviewControlContract } from '@/modules/docs/preview';

import { valueParsingI18n } from './value-parsing.i18n';

/** 值解析示例的双语控件与重置基线 */
export const createPreviewControlContract = (lang: Lang = 'zh') => {
  const i18n = valueParsingI18n[lang];
  return {
    controls: definePreviewControls({
      presentation: 'panel',
      title: i18n.title,
      sections: [
        {
          controls: [
            {
              kind: 'select',
              id: 'inputShape',
              label: i18n.inputShape,
              defaultValue: 'mixed',
              options: [
                { value: 'canonical', label: i18n.canonical },
                { value: 'mixed', label: i18n.mixed },
                { value: 'report', label: i18n.report },
              ],
            },
          ],
        },
      ],
    }),
    canonicalValues: { inputShape: 'mixed' },
    relatedApis: ['collectFormatFields', 'resolveDataRows', 'IRDataFieldDefinition.format'],
  } satisfies PreviewControlContract;
};

/** 缺少语言上下文时采用中文基线 */
export const previewControlContract = createPreviewControlContract();
