import type { Lang } from '@/i18n';
import { definePreviewControls } from '@/modules/docs/preview';
import type { PreviewControlContract } from '@/modules/docs/preview';

import { ribbonPlaygroundI18n } from './ribbon-playground.i18n';

export type RibbonPlaygroundValues = {
  curve: 's-curve' | 'line' | 'smooth';
  crossSection: 'normal' | 'section';
  startWidth: number;
  midWidth: number;
  endWidth: number;
  widthInterpolation: 'smooth' | 'linear' | 'step';
  endCap: 'flat' | 'round' | 'arrow' | 'chevron' | 'arc';
  arrowTip: 'extend' | 'align';
  arcBulge: number;
  strokeSides: 'all' | 'edges' | 'caps';
  labelMode: 'inside' | 'outside' | 'end';
};

const createControls = (lang: Lang) => {
  const t = ribbonPlaygroundI18n[lang];
  return definePreviewControls({
    presentation: 'panel',
    title: t.title,
    sections: [
      {
        label: t.sectionGeometry,
        controls: [
          {
            kind: 'select',
            id: 'curve',
            label: t.curve,
            defaultValue: 's-curve',
            options: [
              { value: 's-curve', label: t.curveSCurve },
              { value: 'line', label: t.curveLine },
              { value: 'smooth', label: t.curveSmooth },
            ],
          },
          {
            kind: 'select',
            id: 'crossSection',
            label: t.crossSection,
            defaultValue: 'normal',
            options: [
              { value: 'normal', label: t.crossNormal },
              { value: 'section', label: t.crossSectionParallel },
            ],
          },
          { kind: 'range', id: 'startWidth', label: t.startWidth, defaultValue: 34, min: 10, max: 50, step: 2 },
          { kind: 'range', id: 'midWidth', label: t.midWidth, defaultValue: 14, min: 4, max: 44, step: 2 },
          { kind: 'range', id: 'endWidth', label: t.endWidth, defaultValue: 28, min: 10, max: 50, step: 2 },
          {
            kind: 'select',
            id: 'widthInterpolation',
            label: t.widthInterpolation,
            defaultValue: 'smooth',
            options: [
              { value: 'smooth', label: t.interpSmooth },
              { value: 'linear', label: t.interpLinear },
              { value: 'step', label: t.interpStep },
            ],
          },
        ],
      },
      {
        label: t.sectionCap,
        controls: [
          {
            kind: 'select',
            id: 'endCap',
            label: t.endCap,
            defaultValue: 'flat',
            options: [
              { value: 'flat', label: t.capFlat },
              { value: 'round', label: t.capRound },
              { value: 'arrow', label: t.capArrow },
              { value: 'chevron', label: t.capChevron },
              { value: 'arc', label: t.capArc },
            ],
          },
          {
            kind: 'select',
            id: 'arrowTip',
            label: t.arrowTip,
            defaultValue: 'extend',
            visibleWhen: { controlId: 'endCap', oneOf: ['arrow'] },
            options: [
              { value: 'extend', label: t.tipExtend },
              { value: 'align', label: t.tipAlign },
            ],
          },
          {
            kind: 'range',
            id: 'arcBulge',
            label: t.arcBulge,
            defaultValue: 10,
            min: -10,
            max: 14,
            step: 2,
            visibleWhen: { controlId: 'endCap', oneOf: ['arc'] },
          },
          {
            kind: 'select',
            id: 'strokeSides',
            label: t.strokeSides,
            defaultValue: 'all',
            options: [
              { value: 'all', label: t.strokeAll },
              { value: 'edges', label: t.strokeEdges },
              { value: 'caps', label: t.strokeCaps },
            ],
          },
        ],
      },
      {
        label: t.sectionLabel,
        controls: [
          {
            kind: 'select',
            id: 'labelMode',
            label: t.labelMode,
            defaultValue: 'inside',
            options: [
              { value: 'inside', label: t.labelInside },
              { value: 'outside', label: t.labelOutside },
              { value: 'end', label: t.labelEnd },
            ],
          },
        ],
      },
    ],
  });
};

export const createPreviewControlContract = (lang: Lang) => {
  const t = ribbonPlaygroundI18n[lang];
  return {
    controls: createControls(lang),
    canonicalValues: {
      curve: 's-curve',
      crossSection: 'normal',
      startWidth: 34,
      midWidth: 14,
      endWidth: 28,
      widthInterpolation: 'smooth',
      endCap: 'flat',
      arrowTip: 'extend',
      arcBulge: 10,
      strokeSides: 'all',
      labelMode: 'inside',
    } satisfies RibbonPlaygroundValues,
    presets: [
      {
        id: 'sankey',
        label: t.presetSankey,
        values: {
          curve: 's-curve',
          crossSection: 'section',
          startWidth: 36,
          midWidth: 36,
          endWidth: 36,
          widthInterpolation: 'linear',
          endCap: 'flat',
          strokeSides: 'edges',
          labelMode: 'inside',
        },
      },
      {
        id: 'arrow',
        label: t.presetArrow,
        values: {
          curve: 'smooth',
          crossSection: 'normal',
          startWidth: 30,
          midWidth: 12,
          endWidth: 28,
          widthInterpolation: 'smooth',
          endCap: 'arrow',
          arrowTip: 'align',
          strokeSides: 'all',
          labelMode: 'end',
        },
      },
      {
        id: 'arc-cap',
        label: t.presetArcCap,
        values: {
          curve: 's-curve',
          crossSection: 'normal',
          startWidth: 32,
          midWidth: 16,
          endWidth: 32,
          widthInterpolation: 'smooth',
          endCap: 'arc',
          arcBulge: 10,
          strokeSides: 'all',
          labelMode: 'outside',
        },
      },
    ],
    relatedApis: [
      'Ribbon.curve',
      'Ribbon.crossSection',
      'Ribbon.width',
      'Ribbon.end',
      'Ribbon.strokeSides',
      'Ribbon.label',
    ],
  } satisfies PreviewControlContract;
};

export const previewControlContract = createPreviewControlContract('zh');
