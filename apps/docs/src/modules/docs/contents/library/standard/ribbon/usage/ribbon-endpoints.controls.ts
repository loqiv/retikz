import type { Lang } from '@/i18n';
import { definePreviewControls } from '@/modules/docs/preview';
import type { PreviewControlContract } from '@/modules/docs/preview';

import { ribbonEndpointsI18n } from './ribbon-endpoints.i18n';

export type RibbonEndpointsValues = {
  startDirection: 'auto' | 'horizontal' | 'angle-60';
  startTangent: 'auto' | 'up' | 'down';
  endDirection: 'auto' | 'horizontal' | 'angle-120';
  endY: number;
  enableVia: boolean;
  viaX: number;
  viaY: number;
  viaCurve: 's-curve' | 'line';
};

const createControls = (lang: Lang) => {
  const t = ribbonEndpointsI18n[lang];
  return definePreviewControls({
    presentation: 'panel',
    title: t.title,
    sections: [
      {
        label: t.sectionEndpoints,
        controls: [
          {
            kind: 'select',
            id: 'startDirection',
            label: t.startDirection,
            defaultValue: 'auto',
            options: [
              { value: 'auto', label: t.dirAuto },
              { value: 'horizontal', label: t.dirHorizontal },
              { value: 'angle-60', label: t.dirAngle60 },
            ],
          },
          {
            kind: 'select',
            id: 'startTangent',
            label: t.startTangent,
            defaultValue: 'auto',
            options: [
              { value: 'auto', label: t.tangentAuto },
              { value: 'up', label: t.tangentUp },
              { value: 'down', label: t.tangentDown },
            ],
          },
          {
            kind: 'select',
            id: 'endDirection',
            label: t.endDirection,
            defaultValue: 'auto',
            options: [
              { value: 'auto', label: t.dirAuto },
              { value: 'horizontal', label: t.dirHorizontal },
              { value: 'angle-120', label: t.dirAngle120 },
            ],
          },
          {
            kind: 'range',
            id: 'endY',
            label: t.endY,
            defaultValue: 148,
            min: 64,
            max: 168,
            step: 8,
          },
        ],
      },
      {
        label: t.sectionVia,
        controls: [
          {
            kind: 'switch',
            id: 'enableVia',
            label: t.enableVia,
            defaultValue: true,
          },
          {
            kind: 'range',
            id: 'viaX',
            label: t.viaX,
            defaultValue: 210,
            min: 130,
            max: 290,
            step: 10,
            visibleWhen: { controlId: 'enableVia', oneOf: [true] },
          },
          {
            kind: 'range',
            id: 'viaY',
            label: t.viaY,
            defaultValue: 64,
            min: 48,
            max: 104,
            step: 8,
            visibleWhen: { controlId: 'enableVia', oneOf: [true] },
          },
          {
            kind: 'select',
            id: 'viaCurve',
            label: t.viaCurve,
            defaultValue: 's-curve',
            visibleWhen: { controlId: 'enableVia', oneOf: [true] },
            options: [
              { value: 's-curve', label: t.viaCurveSCurve },
              { value: 'line', label: t.viaCurveLine },
            ],
          },
        ],
      },
    ],
  });
};

export const createPreviewControlContract = (lang: Lang) => {
  const t = ribbonEndpointsI18n[lang];
  return {
    controls: createControls(lang),
    canonicalValues: {
      startDirection: 'auto',
      startTangent: 'auto',
      endDirection: 'auto',
      endY: 148,
      enableVia: true,
      viaX: 210,
      viaY: 64,
      viaCurve: 's-curve',
    } satisfies RibbonEndpointsValues,
    presets: [
      {
        id: 'direct',
        label: t.presetDirect,
        values: {
          startDirection: 'auto',
          startTangent: 'auto',
          endDirection: 'auto',
          endY: 88,
          enableVia: false,
        },
      },
      {
        id: 'angled-cuts',
        label: t.presetAngled,
        values: {
          startDirection: 'angle-60',
          startTangent: 'up',
          endDirection: 'angle-120',
          endY: 148,
          enableVia: true,
          viaX: 210,
          viaY: 64,
          viaCurve: 's-curve',
        },
      },
      {
        id: 'line-lead',
        label: t.presetLineLead,
        values: {
          startDirection: 'auto',
          startTangent: 'auto',
          endDirection: 'horizontal',
          endY: 156,
          enableVia: true,
          viaX: 180,
          viaY: 72,
          viaCurve: 'line',
        },
      },
    ],
    relatedApis: ['Ribbon.start', 'Ribbon.end', 'Ribbon.via'],
  } satisfies PreviewControlContract;
};

export const previewControlContract = createPreviewControlContract('zh');
