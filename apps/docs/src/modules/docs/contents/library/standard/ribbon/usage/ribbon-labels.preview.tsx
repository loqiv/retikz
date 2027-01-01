import { Layout } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import type { IRRibbonLabel } from '@retikz/standard/ribbon';

import type { Lang } from '@/i18n';

import type { RibbonLabelsValues } from './ribbon-labels.controls';
import { ribbonLabelsI18n } from './ribbon-labels.i18n';

const buildLabel = (values: RibbonLabelsValues, text: string): IRRibbonLabel => {
  const shared = {
    text,
    align: values.align,
    rotate: values.rotate,
    keepUpright: values.keepUpright,
    font: { size: 12 },
  };
  switch (values.mode) {
    case 'inside':
      return { ...shared, position: values.offset, placement: 'inside' };
    case 'outside':
      return {
        ...shared,
        position: values.offset,
        placement: 'outside',
        side: values.side,
        distance: values.distance,
      };
    case 'endpoint':
      return {
        ...shared,
        position: values.endpoint,
        placement: values.endpointPlacement,
        distance: values.distance,
      };
  }
};

/** 渲染 Ribbon 三类互斥标签锚定与旋转模式的交互示例 */
export const renderRibbonLabels = (values: RibbonLabelsValues, lang: Lang = 'zh') => {
  const t = ribbonLabelsI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 420, height: 224 }}>
      <Ribbon
        start={{ position: [96, 152], width: 32, cap: 'round' }}
        via={[[210, 72]]}
        end={{ position: [324, 144], width: 24, cap: 'round' }}
        curve="smooth"
        label={buildLabel(values, t.labelText)}
        style={{ fill: '#3b82f6', opacity: { fill: 0.36 }, stroke: '#1d4ed8', strokeWidth: 1.5 }}
      />
    </Layout>
  );
};
