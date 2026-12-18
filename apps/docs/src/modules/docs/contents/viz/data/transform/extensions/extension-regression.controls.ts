import type { Lang } from '@/i18n';
import type { PreviewControlContract } from '@/modules/docs/preview';
import { definePreviewControls } from '@/modules/docs/preview';

import { extensionRegressionI18n } from './extension-regression.i18n';

/** 自定义拟合器的双语控件与重置基线 */
export const createPreviewControlContract = (lang: Lang = 'zh') => {
  const i18n = extensionRegressionI18n[lang];
  return {
    controls: definePreviewControls({
      presentation: 'panel',
      title: i18n.title,
      sections: [
        {
          controls: [{ kind: 'range', id: 'offset', label: i18n.offset, defaultValue: 0, min: -4, max: 4, step: 1 }],
        },
      ],
    }),
    canonicalValues: { offset: 0 },
    relatedApis: ['defineDataRegression', 'defineDataRegressionImplementation', 'applyDataTransforms'],
  } satisfies PreviewControlContract;
};

/** 中文注册基线 */
export const previewControlContract = createPreviewControlContract();
