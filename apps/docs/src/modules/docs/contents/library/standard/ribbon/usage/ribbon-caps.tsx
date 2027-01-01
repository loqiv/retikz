import { Layout } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { ribbonCapsI18n } from './ribbon-caps.i18n';

export type RibbonCapsProps = { lang?: Lang };

/** 对比 6 类内置端面断面、width.stops 束腰与 edges 双边描边 */
const RibbonCaps: FC<RibbonCapsProps> = ({ lang = 'zh' }) => {
  const t = ribbonCapsI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 460, height: 196 }}>
      <Ribbon
        start={{ position: [24, 34], cap: 'round' }}
        end={{ position: [166, 34], cap: 'round' }}
        curve="line"
        width={18}
        label={{ text: t.round, position: 0.5, placement: 'inside', font: { size: 11 }, textColor: '#ffffff' }}
        style={{ fill: '#3b82f6' }}
      />
      <Ribbon
        start={{ position: [24, 96], cap: { kind: 'arc', bulge: -5 } }}
        end={{ position: [166, 96], cap: { kind: 'arc', bulge: 6 } }}
        curve="line"
        width={20}
        label={{ text: t.bulge, position: 0.5, placement: 'inside', font: { size: 11 }, textColor: '#ffffff' }}
        style={{ fill: '#0ea5e9' }}
      />
      <Ribbon
        start={{ position: [24, 158], cap: 'flat' }}
        end={{ position: [166, 158], cap: 'round' }}
        curve="line"
        width={20}
        strokeSides="edges"
        label={{ text: t.edges, position: 0.5, placement: 'inside', font: { size: 11 } }}
        style={{ fill: '#dbeafe', stroke: '#1d4ed8', strokeWidth: 2 }}
      />

      <Ribbon
        start={{ position: [238, 34], cap: 'flat' }}
        end={{ position: [408, 34], cap: { kind: 'arrow', length: 20, wing: 30, tip: 'align' } }}
        curve="line"
        width={18}
        label={{ text: t.arrowAlign, position: 0.44, placement: 'inside', font: { size: 11 }, textColor: '#ffffff' }}
        style={{ fill: '#8b5cf6' }}
      />
      <Ribbon
        start={{ position: [238, 96], cap: 'square' }}
        end={{ position: [392, 96], cap: { kind: 'arrow', length: 20, wing: 30, tip: 'extend' } }}
        curve="line"
        width={18}
        label={{ text: t.arrowExtend, position: 0.5, placement: 'inside', font: { size: 11 }, textColor: '#ffffff' }}
        style={{ fill: '#ec4899' }}
      />
      <Ribbon
        start={{ position: [238, 158], cap: 'chevron' }}
        end={{ position: [408, 158], cap: { kind: 'arrow', length: 18, wing: 34, tip: 'align' } }}
        curve="line"
        width={{ value: 26, stops: [{ offset: 0.5, width: 10 }] }}
        label={{ text: t.chevron, position: 0.5, placement: 'outside', side: 'left', distance: 6, font: { size: 11 } }}
        style={{ fill: '#10b981' }}
      />
    </Layout>
  );
};

export default RibbonCaps;
