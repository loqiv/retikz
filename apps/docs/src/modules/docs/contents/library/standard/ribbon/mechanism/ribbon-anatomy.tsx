import { Draw, Layout, Node } from '@retikz/react';
import { Ribbon } from '@retikz/standard-react/ribbon';
import { Circle } from '@retikz/standard-react/shape';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { ribbonAnatomyI18n } from './ribbon-anatomy.i18n';

export type RibbonAnatomyProps = { lang?: Lang };

/** 解剖图：把流带拆解为「端点/端面」与「路径/宽度」两类几何事实 */
const RibbonAnatomy: FC<RibbonAnatomyProps> = ({ lang = 'zh' }) => {
  const t = ribbonAnatomyI18n[lang];

  return (
    <Layout viewBox={{ x: 0, y: 0, width: 640, height: 244 }} style={{ maxWidth: '100%', height: 'auto' }}>
      {/* 主体流带：起点竖直平口 + S 曲线变宽 + 末端 align 箭头 */}
      <Ribbon
        start={{ position: [110, 74], width: 44, direction: 'vertical', cap: 'flat' }}
        end={{
          position: [484, 150],
          width: 28,
          direction: 'vertical',
          cap: { kind: 'arrow', length: 34, wing: 48, tip: 'align' },
        }}
        curve="s-curve"
        style={{ fill: 'dodgerblue', opacity: { fill: 0.16 }, stroke: 'currentColor', strokeWidth: 1.5 }}
      />

      {/* 橙色：中心骨架 Spine（s-curve 控制点在水平中点） */}
      <Draw
        way={[
          [110, 74],
          {
            cubic: [
              [297, 74],
              [297, 150],
            ],
          },
          [484, 150],
        ]}
        style={{ stroke: 'darkorange', strokeWidth: 2, dashPattern: [5, 4] }}
      />
      {/* 橙色：中段带宽标尺 w(s) */}
      <Draw
        way={[
          [297, 94],
          [297, 130],
        ]}
        style={{ stroke: 'darkorange', strokeWidth: 2 }}
      />
      <Circle center={[297, 112]} radius={3} style={{ fill: 'darkorange', stroke: 'none' }} />
      <Node
        position={[297, 48]}
        text={t.spine}
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'darkorange' }}
      />
      <Draw
        way={[
          [297, 58],
          [297, 90],
        ]}
        style={{ stroke: 'gray', dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Node
        position={[244, 148]}
        text={t.width}
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'darkorange' }}
      />

      {/* 蓝色：起点截口轴 startAxis 与左右接点 */}
      <Draw
        way={[
          [110, 34],
          [110, 122],
        ]}
        style={{ stroke: 'dodgerblue', strokeWidth: 1.5, dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Draw
        way={[
          [110, 52],
          [110, 96],
        ]}
        style={{ stroke: 'dodgerblue', strokeWidth: 2.5 }}
      />
      <Circle center={[110, 52]} radius={3.5} style={{ fill: 'dodgerblue', stroke: 'none' }} />
      <Circle center={[110, 96]} radius={3.5} style={{ fill: 'dodgerblue', stroke: 'none' }} />
      <Node
        position={[110, 20]}
        text={t.startCut}
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'dodgerblue' }}
      />
      <Node
        position={[56, 52]}
        text={t.leftAttach}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />
      <Node
        position={[54, 96]}
        text={t.rightAttach}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* 蓝色：末端 pullback 回退线、endAxis 箭底与 supportPoint 尖端 */}
      <Draw
        way={[
          [450, 114],
          [450, 198],
        ]}
        style={{ stroke: 'dodgerblue', strokeWidth: 1.25, dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Draw
        way={[
          [484, 114],
          [484, 198],
        ]}
        style={{ stroke: 'dodgerblue', strokeWidth: 1.25, dashPattern: [1, 4], lineCap: 'round' }}
      />
      {/* pullback 水平标尺 */}
      <Draw
        way={[
          [450, 192],
          [484, 192],
        ]}
        style={{ stroke: 'dodgerblue', strokeWidth: 2 }}
      />
      <Circle center={[484, 150]} radius={4} style={{ fill: 'dodgerblue', stroke: 'none' }} />
      <Node
        position={[516, 102]}
        text={t.endCap}
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'dodgerblue' }}
      />
      <Node
        position={[548, 150]}
        text={t.support}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'dodgerblue' }}
      />
      <Node
        position={[467, 208]}
        text={t.pullback}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
      />

      {/* 底部颜色图例 */}
      <Node
        position={[148, 232]}
        text={t.legendEndpoint}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'dodgerblue' }}
      />
      <Node
        position={[320, 232]}
        text={t.legendSpine}
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'darkorange' }}
      />
    </Layout>
  );
};

export default RibbonAnatomy;
