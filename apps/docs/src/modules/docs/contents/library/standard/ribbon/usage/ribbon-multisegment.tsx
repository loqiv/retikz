import { Layout } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import { Sector } from '@retikz/standard-react/shape';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { ribbonMultisegmentI18n } from './ribbon-multisegment.i18n';

export type RibbonMultisegmentProps = { lang?: Lang };

const outerRim = { kind: 'arc' as const, center: [-70, 98] as [number, number], side: 'outer' as const };

/** 径向圆弧起端 + 直出标签段 + C1 平滑 S 曲线收束到目标竖截口 */
const RibbonMultisegment: FC<RibbonMultisegmentProps> = ({ lang = 'zh' }) => {
  const t = ribbonMultisegmentI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 470, height: 196 }}>
      {/* 左侧径向圆弧色块（外部 Sector 组合） */}
      <Sector
        center={[-70, 98]}
        radius={136}
        innerRadius={122}
        startAngle={-24}
        endAngle={-10}
        style={{ fill: '#10b981', stroke: 'none' }}
      />
      <Sector
        center={[-70, 98]}
        radius={136}
        innerRadius={122}
        startAngle={-7}
        endAngle={7}
        style={{ fill: '#8b5cf6', stroke: 'none' }}
      />
      <Sector
        center={[-70, 98]}
        radius={136}
        innerRadius={122}
        startAngle={10}
        endAngle={24}
        style={{ fill: '#f97316', stroke: 'none' }}
      />

      {/* 三条分段流带：第 0 段直线承托外侧对齐标签，第 1 段 s-curve 保持 C1 切线衔接 */}
      <Ribbon
        start={{ position: [60, 56], direction: 'vertical', cap: outerRim }}
        via={[{ position: [210, 56], curve: 'line' }]}
        end={{ position: [388, 48], curve: 's-curve', direction: 'vertical' }}
        width={{ value: 12, interpolation: 'linear' }}
        label={[
          {
            text: t.eventA,
            placement: 'outside',
            position: { segment: 0, offset: 0.04 },
            side: 'left',
            align: 'start',
            distance: 4,
            font: { size: 11 },
          },
          { text: t.targetTop, position: 'end', align: 'start', distance: 8, font: { size: 11 } },
        ]}
        style={{ fill: '#10b981', opacity: { fill: 0.65 } }}
      />

      <Ribbon
        start={{ position: [68, 98], direction: 'vertical', cap: outerRim }}
        via={[{ position: [210, 98], curve: 'line' }]}
        end={{ position: [388, 66], curve: 's-curve', direction: 'vertical' }}
        width={{ value: 14, interpolation: 'linear' }}
        label={{
          text: t.eventB,
          placement: 'outside',
          position: { segment: 0, offset: 0.04 },
          side: 'left',
          align: 'start',
          distance: 4,
          font: { size: 11 },
        }}
        style={{ fill: '#8b5cf6', opacity: { fill: 0.6 } }}
      />

      <Ribbon
        start={{ position: [60, 140], direction: 'vertical', cap: outerRim }}
        via={[{ position: [210, 140], curve: 'line' }]}
        end={{ position: [388, 138], curve: 's-curve', direction: 'vertical' }}
        width={{ value: 14, interpolation: 'linear' }}
        label={[
          {
            text: t.eventC,
            placement: 'outside',
            position: { segment: 0, offset: 0.04 },
            side: 'left',
            align: 'start',
            distance: 4,
            font: { size: 11 },
          },
          { text: t.targetBottom, position: 'end', align: 'start', distance: 8, font: { size: 11 } },
        ]}
        style={{ fill: '#f97316', opacity: { fill: 0.65 } }}
      />
    </Layout>
  );
};

export default RibbonMultisegment;
