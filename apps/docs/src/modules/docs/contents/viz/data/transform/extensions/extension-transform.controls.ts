import type { Lang } from '@/i18n';
import { definePreviewControls } from '@/modules/docs/preview';
import type { PreviewControlContract } from '@/modules/docs/preview';

import { extensionTransformI18n } from './extension-transform.i18n';

/** 自定义变换示例的双语控件与重置基线 */
export const createPreviewControlContract = (lang: Lang = 'zh') => {
  const i18n = extensionTransformI18n[lang];
  return {
    controls: definePreviewControls({
      presentation: 'panel',
      title: i18n.title,
      sections: [
        {
          controls: [{ kind: 'range', id: 'factor', label: i18n.factor, defaultValue: 2, min: 0.5, max: 3, step: 0.5 }],
        },
      ],
    }),
    canonicalValues: { factor: 2 },
    relatedApis: ['defineDataTransform', 'defineDataTransformImplementation', 'applyDataTransforms'],
  } satisfies PreviewControlContract;
};

/** 缺少语言上下文时采用中文基线 */
export const previewControlContract = createPreviewControlContract();
