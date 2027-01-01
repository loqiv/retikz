import { Draw, Layout, Node } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { ribbonCrossSectionI18n } from './ribbon-cross-section.i18n';

export type RibbonCrossSectionProps = { lang?: Lang };

/** 同一条陡斜 S 曲线流带在 normal 与 section 模式下的同尺度几何对照 */
const RibbonCrossSectionFigure: FC<RibbonCrossSectionProps> = ({ lang = 'zh' }) => {
  const t = ribbonCrossSectionI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 640, height: 248 }} style={{ maxWidth: '100%', height: 'auto' }}>
      {/* 左图：crossSection="normal" */}
      <Node position={[154, 18]} text={t.normalTitle} style={{ stroke: 'none', fill: 'none', font: { size: 13 } }} />
      <Node
        position={[154, 36]}
        text={t.normalSub}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* 首尾与中点竖直参照虚线 */}
      <Draw
        way={[
          [54, 52],
          [54, 214],
        ]}
        style={{ stroke: 'gray', dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Draw
        way={[
          [154, 52],
          [154, 214],
        ]}
        style={{ stroke: 'gray', dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Draw
        way={[
          [254, 52],
          [254, 214],
        ]}
        style={{ stroke: 'gray', dashPattern: [1, 4], lineCap: 'round' }}
      />

      <Ribbon
        start={{ position: [54, 78], direction: 'vertical' }}
        end={{ position: [254, 186], direction: 'vertical' }}
        width={34}
        curve="s-curve"
        crossSection="normal"
        style={{ fill: 'dodgerblue', opacity: { fill: 0.28 }, stroke: 'dodgerblue', strokeWidth: 1.5 }}
      />
      {/* 中心骨架 */}
      <Draw
        way={[
          [54, 78],
          {
            cubic: [
              [154, 78],
              [154, 186],
            ],
          },
          [254, 186],
        ]}
        style={{ stroke: 'currentColor', opacity: { stroke: 0.45 }, dashPattern: [4, 3] }}
      />
      {/* 中点 (154, 132) 处局部法向剖切标尺（切线方向 dx=100, dy=108 -> 斜率约 1.08，法线约 (0.73, -0.68)） */}
      <Draw
        way={[
          [166.5, 120.5],
          [141.5, 143.5],
        ]}
        style={{ stroke: 'dodgerblue', strokeWidth: 2.5 }}
      />
      <Node
        position={[222, 108]}
        text={t.normalAxis}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'dodgerblue' }}
      />
      <Node
        position={[154, 228]}
        text={t.verticalCut}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* 右图：crossSection="section"（完全相同的起止坐标、曲线与宽度 34） */}
      <Node position={[484, 18]} text={t.sectionTitle} style={{ stroke: 'none', fill: 'none', font: { size: 13 } }} />
      <Node
        position={[484, 36]}
        text={t.sectionSub}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      <Draw
        way={[
          [384, 52],
          [384, 214],
        ]}
        style={{ stroke: 'gray', dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Draw
        way={[
          [484, 52],
          [484, 214],
        ]}
        style={{ stroke: 'gray', dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Draw
        way={[
          [584, 52],
          [584, 214],
        ]}
        style={{ stroke: 'gray', dashPattern: [1, 4], lineCap: 'round' }}
      />

      <Ribbon
        start={{ position: [384, 78], direction: 'vertical' }}
        end={{ position: [584, 186], direction: 'vertical' }}
        width={34}
        curve="s-curve"
        crossSection="section"
        style={{ fill: 'darkorange', opacity: { fill: 0.28 }, stroke: 'darkorange', strokeWidth: 1.5 }}
      />
      <Draw
        way={[
          [384, 78],
          {
            cubic: [
              [484, 78],
              [484, 186],
            ],
          },
          [584, 186],
        ]}
        style={{ stroke: 'currentColor', opacity: { stroke: 0.45 }, dashPattern: [4, 3] }}
      />
      {/* 中点 (484, 132) 处恒定竖直截口标尺（精确高度 34：115 到 149） */}
      <Draw
        way={[
          [484, 115],
          [484, 149],
        ]}
        style={{ stroke: 'darkorange', strokeWidth: 2.5 }}
      />
      <Node
        position={[542, 114]}
        text={t.sectionAxis}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'darkorange' }}
      />
      <Node
        position={[484, 228]}
        text={t.verticalEqual}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'darkorange' }}
      />
    </Layout>
  );
};

export default RibbonCrossSectionFigure;
