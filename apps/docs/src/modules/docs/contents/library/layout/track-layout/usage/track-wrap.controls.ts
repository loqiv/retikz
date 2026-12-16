import type { Lang } from '@/i18n';
import type { PreviewControlContract } from '@/modules/docs/preview';
import { definePreviewControls } from '@/modules/docs/preview';

import { trackWrapI18n } from './track-wrap.i18n';

/** 同一场景的本地化控件与重置基线 */
export const createPreviewControlContract = (lang: Lang) => {
  const text = trackWrapI18n[lang];
  const controls = definePreviewControls({
    presentation: 'panel',
    title: text.title,
    sections: [
      {
        controls: [
          {
            id: 'direction',
            kind: 'select',
            defaultValue: 'vertical',
            label: text.direction,
            options: [
              { value: 'vertical', label: text.directionVertical },
              { value: 'horizontal', label: text.directionHorizontal },
            ],
          },
          {
            id: 'wrap',
            kind: 'select',
            defaultValue: 'wrap',
            label: text.wrap,
            options: [
              { value: 'wrap', label: text.wrapEnabled },
              { value: 'nowrap', label: text.wrapDisabled },
            ],
          },
          {
            id: 'trackScope',
            kind: 'select',
            defaultValue: 'uniform',
            label: text.trackScope,
            visibleWhen: { controlId: 'wrap', oneOf: ['wrap'] },
            options: [
              { value: 'uniform', label: text.scopeUniform },
              { value: 'per-line', label: text.scopePerLine },
            ],
          },
          {
            id: 'height',
            kind: 'range',
            min: 108,
            max: 296,
            step: 1,
            defaultValue: 156,
            label: text.height,
            visibleWhen: { controlId: 'direction', oneOf: ['vertical'] },
          },
          {
            id: 'width',
            kind: 'range',
            min: 300,
            max: 760,
            step: 1,
            defaultValue: 560,
            label: text.width,
            visibleWhen: { controlId: 'direction', oneOf: ['horizontal'] },
          },
          { id: 'gap', kind: 'range', min: 4, max: 16, step: 1, defaultValue: 8, label: text.gap },
        ],
      },
    ],
  });

  return {
    controls,
    canonicalValues: {
      direction: 'vertical',
      wrap: 'wrap',
      trackScope: 'uniform',
      height: 156,
      width: 560,
      gap: 8,
    },
    presets: [
      {
        id: 'two-col-per-line',
        label: text.presetTwoColPerLine,
        values: {
          direction: 'vertical',
          wrap: 'wrap',
          trackScope: 'per-line',
          height: 156,
          width: 560,
          gap: 8,
        },
      },
      {
        id: 'three-col-banner',
        label: text.presetThreeColBanner,
        values: {
          direction: 'vertical',
          wrap: 'wrap',
          trackScope: 'per-line',
          height: 112,
          width: 560,
          gap: 8,
        },
      },
      {
        id: 'horizontal-flow',
        label: text.presetHorizontalFlow,
        values: {
          direction: 'horizontal',
          wrap: 'wrap',
          trackScope: 'per-line',
          height: 156,
          width: 560,
          gap: 8,
        },
      },
    ],
    relatedApis: [
      'TrackLayout.direction',
      'TrackLayout.wrap',
      'TrackLayout.trackScope',
      'TrackLayout.size',
      'TrackLayout.gap',
    ],
  } satisfies PreviewControlContract;
};

/** 中文注册基线 */
export const previewControlContract = createPreviewControlContract('zh');
