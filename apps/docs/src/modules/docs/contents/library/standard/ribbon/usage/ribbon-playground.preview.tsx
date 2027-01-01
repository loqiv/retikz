import { Draw, Layout } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import type { IRRibbonCap, IRRibbonLabel } from '@retikz/standard/ribbon';

import type { Lang } from '@/i18n';

import type { RibbonPlaygroundValues } from './ribbon-playground.controls';
import { ribbonPlaygroundI18n } from './ribbon-playground.i18n';

const buildEndCap = (values: RibbonPlaygroundValues): IRRibbonCap => {
  switch (values.endCap) {
    case 'arrow':
      return { kind: 'arrow', length: 24, wing: Math.max(values.endWidth + 14, 28), tip: values.arrowTip };
    case 'arc':
      return { kind: 'arc', bulge: values.arcBulge };
    default:
      return values.endCap;
  }
};

const buildLabel = (values: RibbonPlaygroundValues, text: string): IRRibbonLabel => {
  switch (values.labelMode) {
    case 'outside':
      return { text, position: 0.5, placement: 'outside', side: 'left', distance: 8, font: { size: 12 } };
    case 'end':
      return { text, position: 'end', placement: 'outside', align: 'start', distance: 8, font: { size: 12 } };
    default:
      return { text, position: 0.5, placement: 'inside', font: { size: 12 } };
  }
};

/** 渲染 Ribbon 交互式 playground */
export const renderRibbonPlayground = (values: RibbonPlaygroundValues, lang: Lang = 'zh') => {
  const t = ribbonPlaygroundI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 420, height: 216 }}>
      {/* 起止端面参考虚线，便于观察 crossSection 与 arrow tip 对齐 */}
      <Draw
        way={[
          [48, 16],
          [48, 198],
        ]}
        style={{ stroke: 'gray', opacity: { stroke: 0.55 }, dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Draw
        way={[
          [324, 16],
          [324, 198],
        ]}
        style={{ stroke: 'gray', opacity: { stroke: 0.55 }, dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Ribbon
        start={{ position: [48, 56], width: values.startWidth, direction: 'vertical', cap: 'flat' }}
        via={values.curve === 'smooth' ? [[190, 64]] : undefined}
        end={{ position: [324, 158], width: values.endWidth, direction: 'vertical', cap: buildEndCap(values) }}
        curve={values.curve}
        crossSection={values.crossSection}
        width={{
          interpolation: values.widthInterpolation,
          stops: [{ offset: 0.5, width: values.midWidth }],
        }}
        strokeSides={values.strokeSides}
        label={buildLabel(values, t.labelText)}
        style={{ fill: '#3b82f6', opacity: { fill: 0.42 }, stroke: '#1d4ed8', strokeWidth: 2 }}
      />
    </Layout>
  );
};
