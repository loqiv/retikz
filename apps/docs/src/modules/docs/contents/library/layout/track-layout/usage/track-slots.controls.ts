import type { Lang } from '@/i18n';
import type { PreviewControlContract } from '@/modules/docs/preview';
import { definePreviewControls } from '@/modules/docs/preview';

import { trackSlotsI18n } from './track-slots.i18n';

/** 同一场景的本地化控件与重置基线 */
export const createPreviewControlContract = (lang: Lang) => {
  const text = trackSlotsI18n[lang];
  const controls = definePreviewControls({
    presentation: 'panel',
    title: text.title,
    sections: [
      {
        controls: [
          { id: 'width', kind: 'range', min: 380, max: 540, step: 1, defaultValue: 480, label: text.width },
          {
            id: 'middleTrackWidth',
            kind: 'range',
            min: 56,
            max: 112,
            step: 1,
            defaultValue: 76,
            label: text.middleTrackWidth,
          },
          { id: 'slotGap', kind: 'range', min: 4, max: 24, step: 1, defaultValue: 12, label: text.slotGap },
          {
            id: 'middleJustify',
            kind: 'select',
            defaultValue: 'center',
            label: text.middleJustify,
            options: [
              { value: 'start', label: text.justifyStart },
              { value: 'center', label: text.justifyCenter },
              { value: 'end', label: text.justifyEnd },
              { value: 'stretch', label: text.justifyStretch },
            ],
          },
          {
            id: 'slotOverrideJustify',
            kind: 'select',
            defaultValue: 'end',
            label: text.slotOverrideJustify,
            options: [
              { value: 'inherit', label: text.justifyInherit },
              { value: 'start', label: text.justifyStart },
              { value: 'center', label: text.justifyCenter },
              { value: 'end', label: text.justifyEnd },
              { value: 'stretch', label: text.justifyStretch },
            ],
          },
        ],
      },
    ],
  });

  return {
    controls,
    canonicalValues: {
      width: 480,
      middleTrackWidth: 76,
      slotGap: 12,
      middleJustify: 'center',
      slotOverrideJustify: 'end',
    },
    relatedApis: ['TrackLayout.size', 'TrackLayout.tracks', 'TrackLayout.slotGap', 'TrackLayoutSlot.justify'],
  } satisfies PreviewControlContract;
};

/** 中文注册基线 */
export const previewControlContract = createPreviewControlContract('zh');
