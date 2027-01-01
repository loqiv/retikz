import { Layout, Node } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import { Rectangle } from '@retikz/standard-react/shape';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { ribbonSankeyI18n } from './ribbon-sankey.i18n';

export type RibbonSankeyProps = { lang?: Lang };

/** 组合外部竖条与平行截面流带，在陡斜折弯处保持等高垂直截面 */
const RibbonSankey: FC<RibbonSankeyProps> = ({ lang = 'zh' }) => {
  const t = ribbonSankeyI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 460, height: 196 }}>
      {/* 平行截面流带：流带只负责半透明带体，竖条由外部 Rectangle 组合 */}
      <Ribbon
        start={[94, 34]}
        end={[224, 36]}
        width={22}
        crossSection="section"
        style={{ fill: '#3b82f6', opacity: { fill: 0.36 } }}
      />
      <Ribbon
        start={[94, 54]}
        end={[224, 152]}
        width={18}
        crossSection="section"
        style={{ fill: '#3b82f6', opacity: { fill: 0.32 } }}
      />
      <Ribbon
        start={[94, 96]}
        end={[224, 58]}
        width={20}
        crossSection="section"
        style={{ fill: '#0ea5e9', opacity: { fill: 0.36 } }}
      />
      <Ribbon
        start={[94, 152]}
        end={[224, 108]}
        width={26}
        crossSection="section"
        style={{ fill: '#e11d48', opacity: { fill: 0.32 } }}
      />
      <Ribbon
        start={[236, 46]}
        end={[366, 56]}
        width={34}
        crossSection="section"
        style={{ fill: '#3b82f6', opacity: { fill: 0.36 } }}
      />
      <Ribbon
        start={[236, 108]}
        end={[366, 134]}
        width={26}
        crossSection="section"
        style={{ fill: '#e11d48', opacity: { fill: 0.32 } }}
      />
      <Ribbon
        start={[236, 152]}
        end={[366, 86]}
        width={18}
        crossSection="section"
        style={{ fill: '#10b981', opacity: { fill: 0.36 } }}
      />

      {/* 左中右三列节点竖条 */}
      <Rectangle corner1={[84, 22]} width={8} height={42} style={{ fill: '#2563eb', stroke: 'none' }} />
      <Rectangle corner1={[84, 82]} width={8} height={28} style={{ fill: '#0284c7', stroke: 'none' }} />
      <Rectangle corner1={[84, 136]} width={8} height={32} style={{ fill: '#e11d48', stroke: 'none' }} />

      <Rectangle corner1={[226, 24]} width={8} height={46} style={{ fill: '#2563eb', stroke: 'none' }} />
      <Rectangle corner1={[226, 92]} width={8} height={32} style={{ fill: '#e11d48', stroke: 'none' }} />
      <Rectangle corner1={[226, 140]} width={8} height={24} style={{ fill: '#059669', stroke: 'none' }} />

      <Rectangle corner1={[368, 36]} width={8} height={60} style={{ fill: '#2563eb', stroke: 'none' }} />
      <Rectangle corner1={[368, 118]} width={8} height={34} style={{ fill: '#e11d48', stroke: 'none' }} />

      {/* 外部节点标签 */}
      <Node position={[44, 43]} text={t.cohortA} style={{ fill: 'none', stroke: 'none', font: { size: 12 } }} />
      <Node position={[44, 96]} text={t.cohortB} style={{ fill: 'none', stroke: 'none', font: { size: 12 } }} />
      <Node position={[44, 152]} text={t.cohortC} style={{ fill: 'none', stroke: 'none', font: { size: 12 } }} />

      <Node position={[268, 47]} text={t.signal} style={{ fill: 'none', stroke: 'none', font: { size: 11 } }} />
      <Node position={[264, 108]} text={t.context} style={{ fill: 'none', stroke: 'none', font: { size: 11 } }} />
      <Node position={[266, 152]} text={t.response} style={{ fill: 'none', stroke: 'none', font: { size: 11 } }} />

      <Node position={[410, 66]} text={t.stable} style={{ fill: 'none', stroke: 'none', font: { size: 12 } }} />
      <Node position={[410, 135]} text={t.shifted} style={{ fill: 'none', stroke: 'none', font: { size: 12 } }} />
    </Layout>
  );
};

export default RibbonSankey;
