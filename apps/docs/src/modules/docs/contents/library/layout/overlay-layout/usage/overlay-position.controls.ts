import type { Lang } from '@/i18n';
import type { PreviewControlContract } from '@/modules/docs/preview';
import { definePreviewControls } from '@/modules/docs/preview';

import { overlayPositionI18n } from './overlay-position.i18n';

/** 同一场景的本地化控件与重置基线 */
export const createPreviewControlContract = (lang: Lang) => {
  const text = overlayPositionI18n[lang];
  const controls = definePreviewControls({
    presentation: 'panel',
    title: text.title,
    sections: [
      {
        controls: [
          { id: 'x', kind: 'range', min: 30, max: 240, step: 1, defaultValue: 180, label: text.x },
          { id: 'y', kind: 'range', min: 20, max: 110, step: 1, defaultValue: 50, label: text.y },
          {
            id: 'self',
            kind: 'select',
            defaultValue: 'top-right',
            label: text.self,
            options: [
              { value: 'top-left', label: text.self0 },
              { value: 'center', label: text.self1 },
              { value: 'top-right', label: text.self2 },
            ],
          },
          { id: 'width', kind: 'range', min: 80, max: 180, step: 1, defaultValue: 120, label: text.width },
        ],
      },
    ],
  });

  return {
    controls,
    canonicalValues: { x: 180, y: 50, self: 'top-right', width: 120 },
    relatedApis: ['OverlayLayoutItem.placement'],
  } satisfies PreviewControlContract;
};

/** 中文注册基线 */
export const previewControlContract = createPreviewControlContract('zh');
