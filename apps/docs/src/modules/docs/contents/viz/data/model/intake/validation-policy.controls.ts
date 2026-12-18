import type { Lang } from '@/i18n';
import { definePreviewControls } from '@/modules/docs/preview';
import type { PreviewControlContract } from '@/modules/docs/preview';

import { validationPolicyI18n } from './validation-policy.i18n';

/** 校验策略示例的双语控件与重置基线 */
export const createPreviewControlContract = (lang: Lang = 'zh') => {
  const i18n = validationPolicyI18n[lang];
  return {
    controls: definePreviewControls({
      presentation: 'panel',
      title: i18n.title,
      sections: [
        {
          controls: [
            {
              kind: 'select',
              id: 'dataset',
              label: i18n.dataset,
              defaultValue: 'dirty',
              options: [
                { value: 'clean', label: i18n.clean },
                { value: 'dirty', label: i18n.dirty },
                { value: 'allInvalid', label: i18n.allInvalid },
              ],
            },
            {
              kind: 'select',
              id: 'policy',
              label: i18n.policy,
              defaultValue: 'skip',
              options: [
                { value: 'skip', label: i18n.skip },
                { value: 'sample', label: i18n.sample },
                { value: 'error', label: i18n.error },
              ],
            },
          ],
        },
      ],
    }),
    canonicalValues: { dataset: 'dirty', policy: 'skip' },
    relatedApis: ['resolveDataRows', 'assertBoundData', 'assertAllValuesValid'],
  } satisfies PreviewControlContract;
};

/** 缺少语言上下文时采用中文基线 */
export const previewControlContract = createPreviewControlContract();
