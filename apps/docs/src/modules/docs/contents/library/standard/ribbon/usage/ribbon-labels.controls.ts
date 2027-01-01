import type { Lang } from '@/i18n';
import { definePreviewControls } from '@/modules/docs/preview';
import type { PreviewControlContract } from '@/modules/docs/preview';

import { ribbonLabelsI18n } from './ribbon-labels.i18n';

export type RibbonLabelsValues = {
  mode: 'inside' | 'outside' | 'endpoint';
  offset: number;
  side: 'left' | 'right';
  endpoint: 'start' | 'end';
  endpointPlacement: 'outside' | 'inside';
  distance: number;
  align: 'start' | 'middle' | 'end';
  rotate: 'none' | 'tangent' | 'radial';
  keepUpright: boolean;
};

const createControls = (lang: Lang) => {
  const t = ribbonLabelsI18n[lang];
  return definePreviewControls({
    presentation: 'panel',
    title: t.title,
    sections: [
      {
        label: t.sectionPlacement,
        controls: [
          {
            kind: 'select',
            id: 'mode',
            label: t.mode,
            defaultValue: 'outside',
            options: [
              { value: 'inside', label: t.modeInside },
              { value: 'outside', label: t.modeOutside },
              { value: 'endpoint', label: t.modeEndpoint },
            ],
          },
          {
            kind: 'range',
            id: 'offset',
            label: t.offset,
            defaultValue: 0.35,
            min: 0.15,
            max: 0.85,
            step: 0.05,
            visibleWhen: { controlId: 'mode', oneOf: ['inside', 'outside'] },
          },
          {
            kind: 'select',
            id: 'side',
            label: t.side,
            defaultValue: 'left',
            visibleWhen: { controlId: 'mode', oneOf: ['outside'] },
            options: [
              { value: 'left', label: t.sideLeft },
              { value: 'right', label: t.sideRight },
            ],
          },
          {
            kind: 'select',
            id: 'endpoint',
            label: t.endpoint,
            defaultValue: 'end',
            visibleWhen: { controlId: 'mode', oneOf: ['endpoint'] },
            options: [
              { value: 'start', label: t.endpointStart },
              { value: 'end', label: t.endpointEnd },
            ],
          },
          {
            kind: 'select',
            id: 'endpointPlacement',
            label: t.endpointPlacement,
            defaultValue: 'outside',
            visibleWhen: { controlId: 'mode', oneOf: ['endpoint'] },
            options: [
              { value: 'outside', label: t.placementOutside },
              { value: 'inside', label: t.placementInside },
            ],
          },
          {
            kind: 'range',
            id: 'distance',
            label: t.distance,
            defaultValue: 10,
            min: 2,
            max: 24,
            step: 2,
            visibleWhen: { controlId: 'mode', oneOf: ['outside', 'endpoint'] },
          },
        ],
      },
      {
        label: t.sectionLayout,
        controls: [
          {
            kind: 'select',
            id: 'align',
            label: t.align,
            defaultValue: 'middle',
            options: [
              { value: 'start', label: t.alignStart },
              { value: 'middle', label: t.alignMiddle },
              { value: 'end', label: t.alignEnd },
            ],
          },
          {
            kind: 'select',
            id: 'rotate',
            label: t.rotate,
            defaultValue: 'tangent',
            options: [
              { value: 'none', label: t.rotateNone },
              { value: 'tangent', label: t.rotateTangent },
              { value: 'radial', label: t.rotateRadial },
            ],
          },
          {
            kind: 'switch',
            id: 'keepUpright',
            label: t.keepUpright,
            defaultValue: true,
            visibleWhen: { controlId: 'rotate', oneOf: ['radial'] },
          },
        ],
      },
    ],
  });
};

export const createPreviewControlContract = (lang: Lang) => {
  const t = ribbonLabelsI18n[lang];
  return {
    controls: createControls(lang),
    canonicalValues: {
      mode: 'outside',
      offset: 0.35,
      side: 'left',
      endpoint: 'end',
      endpointPlacement: 'outside',
      distance: 10,
      align: 'middle',
      rotate: 'tangent',
      keepUpright: true,
    } satisfies RibbonLabelsValues,
    presets: [
      {
        id: 'inside',
        label: t.presetInside,
        values: {
          mode: 'inside',
          offset: 0.5,
          align: 'middle',
          rotate: 'tangent',
        },
      },
      {
        id: 'outside',
        label: t.presetOutside,
        values: {
          mode: 'outside',
          offset: 0.35,
          side: 'left',
          distance: 10,
          align: 'middle',
          rotate: 'tangent',
        },
      },
      {
        id: 'start-radial',
        label: t.presetStartRadial,
        values: {
          mode: 'endpoint',
          endpoint: 'start',
          endpointPlacement: 'outside',
          distance: 12,
          align: 'middle',
          rotate: 'radial',
          keepUpright: true,
        },
      },
    ],
    relatedApis: ['Ribbon.label'],
  } satisfies PreviewControlContract;
};

export const previewControlContract = createPreviewControlContract('zh');
