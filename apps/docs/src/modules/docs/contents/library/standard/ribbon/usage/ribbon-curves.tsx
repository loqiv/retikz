import { Layout, Node } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { ribbonCurvesI18n } from './ribbon-curves.i18n';

export type RibbonCurvesDemoProps = { lang?: Lang };

/** 平铺对比四种路径连接方式 */
const Demo: FC<RibbonCurvesDemoProps> = ({ lang = 'zh' }) => {
  const t = ribbonCurvesI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 640, height: 118 }}>
      <Node position={[86, 18]} text={t.line} style={{ stroke: 'none', fill: 'none', font: { size: 12 } }} />
      <Ribbon
        start={{ position: [24, 92], width: 20 }}
        end={{ position: [148, 50], width: 12 }}
        curve="line"
        style={{ fill: '#3b82f6', opacity: { fill: 0.72 } }}
      />

      <Node position={[244, 18]} text={t.sCurve} style={{ stroke: 'none', fill: 'none', font: { size: 12 } }} />
      <Ribbon
        start={{ position: [182, 92], width: 20 }}
        end={{ position: [306, 50], width: 12 }}
        curve="s-curve"
        style={{ fill: '#0ea5e9', opacity: { fill: 0.72 } }}
      />

      <Node position={[404, 18]} text={t.smooth} style={{ stroke: 'none', fill: 'none', font: { size: 12 } }} />
      <Ribbon
        start={{ position: [340, 92], width: 18 }}
        via={[[402, 46]]}
        end={{ position: [466, 88], width: 12 }}
        curve="smooth"
        style={{ fill: '#8b5cf6', opacity: { fill: 0.72 } }}
      />

      <Node position={[560, 18]} text={t.arc} style={{ stroke: 'none', fill: 'none', font: { size: 12 } }} />
      <Ribbon
        start={{ position: [506, 90], width: 14, tangent: [0.35, -1] }}
        end={{ position: [612, 90], width: 14, curve: 'arc' }}
        style={{ fill: '#10b981', opacity: { fill: 0.72 } }}
      />
    </Layout>
  );
};

export default Demo;
