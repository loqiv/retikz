import type { Lang } from '@/i18n';
import { definePreviewControls } from '@/modules/docs/preview';
import type { PreviewControlContract } from '@/modules/docs/preview';

import { ribbonAlignI18n } from './ribbon-align.i18n';

export type RibbonAlignValues = {
  align: 'center' | 'left' | 'right';
  curve: 'line' | 's-curve';
  width: number;
  startCap: 'flat' | 'round' | 'square' | 'chevron';
  endCap: 'arrow' | 'round' | 'chevron' | 'flat';
  arrowTip: 'align' | 'extend';
};

const createControls = (lang: Lang) => {
  const t = ribbonAlignI18n[lang];
  return definePreviewControls({
    presentation: 'panel',
    title: t.title,
    sections: [
      {
        label: t.sectionAlign,
        controls: [
          {
            kind: 'select',
            id: 'align',
            label: t.align,
            defaultValue: 'left',
            options: [
              { value: 'center', label: t.alignCenter },
              { value: 'left', label: t.alignLeft },
              { value: 'right', label: t.alignRight },
            ],
          },
          {
            kind: 'select',
            id: 'curve',
            label: t.curve,
            defaultValue: 'line',
            options: [
              { value: 'line', label: t.curveLine },
              { value: 's-curve', label: t.curveSCurve },
            ],
          },
          {
            kind: 'range',
            id: 'width',
            label: t.width,
            defaultValue: 24,
            min: 12,
            max: 36,
            step: 4,
          },
        ],
      },
      {
        label: t.sectionCaps,
        controls: [
          {
            kind: 'select',
            id: 'startCap',
            label: t.startCap,
            defaultValue: 'round',
            options: [
              { value: 'flat', label: t.capFlat },
              { value: 'round', label: t.capRound },
              { value: 'square', label: t.capSquare },
              { value: 'chevron', label: t.capChevron },
            ],
          },
          {
            kind: 'select',
            id: 'endCap',
            label: t.endCap,
            defaultValue: 'arrow',
            options: [
              { value: 'arrow', label: t.capArrow },
              { value: 'round', label: t.capRound },
              { value: 'chevron', label: t.capChevron },
              { value: 'flat', label: t.capFlat },
            ],
          },
          {
            kind: 'select',
            id: 'arrowTip',
            label: t.arrowTip,
            defaultValue: 'align',
            visibleWhen: { controlId: 'endCap', oneOf: ['arrow'] },
            options: [
              { value: 'align', label: t.tipAlign },
              { value: 'extend', label: t.tipExtend },
            ],
          },
        ],
      },
    ],
  });
};

export const createPreviewControlContract = (lang: Lang) => {
  const t = ribbonAlignI18n[lang];
  return {
    controls: createControls(lang),
    canonicalValues: {
      align: 'left',
      curve: 'line',
      width: 24,
      startCap: 'round',
      endCap: 'arrow',
      arrowTip: 'align',
    } satisfies RibbonAlignValues,
    presets: [
      {
        id: 'left-arrow',
        label: t.presetLeftArrow,
        values: {
          align: 'left',
          curve: 'line',
          width: 24,
          startCap: 'round',
          endCap: 'arrow',
          arrowTip: 'align',
        },
      },
      {
        id: 'center-extend',
        label: t.presetCenterExtend,
        values: {
          align: 'center',
          curve: 'line',
          width: 24,
          startCap: 'square',
          endCap: 'arrow',
          arrowTip: 'extend',
        },
      },
      {
        id: 'right-curve',
        label: t.presetRightCurve,
        values: {
          align: 'right',
          curve: 's-curve',
          width: 28,
          startCap: 'chevron',
          endCap: 'arrow',
          arrowTip: 'align',
        },
      },
    ],
    relatedApis: ['Ribbon.align', 'Ribbon.start', 'Ribbon.end'],
  } satisfies PreviewControlContract;
};

export const previewControlContract = createPreviewControlContract('zh');
