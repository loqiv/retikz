import type { Lang } from '@/i18n';
import { definePreviewControls } from '@/modules/docs/preview';
import type { PreviewControlContract } from '@/modules/docs/preview';

import { extensionStatisticsI18n } from './extension-statistics.i18n';

/** 自定义算子示例的双语控件与重置基线 */
export const createPreviewControlContract = (lang: Lang = 'zh') => {
  const i18n = extensionStatisticsI18n[lang];
  return {
    controls: definePreviewControls({
      presentation: 'panel',
      title: i18n.title,
      sections: [
        {
          controls: [
            {
              kind: 'select',
              id: 'operator',
              label: i18n.operator,
              defaultValue: 'reducer',
              options: [
                { value: 'reducer', label: i18n.reducer },
                { value: 'selector', label: i18n.selector },
              ],
            },
          ],
        },
      ],
    }),
    canonicalValues: { operator: 'reducer' },
    relatedApis: ['defineStatisticsReducer', 'defineRowSelector'],
  } satisfies PreviewControlContract;
};

/** 缺少语言上下文时采用中文基线 */
export const previewControlContract = createPreviewControlContract();
