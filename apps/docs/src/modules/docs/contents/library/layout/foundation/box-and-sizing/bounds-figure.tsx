import { Draw, Layout, Node } from '@retikz/react';
import { Rectangle } from '@retikz/standard-react/shape';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { boundsFigureI18n } from './bounds-figure.i18n';

/** 容器与子项几何边界示意图的语言参数 */
export type BoundsFigureProps = Readonly<{ lang?: Lang }>;

/** 并排对照容器的两层边界与子项的四类边界，以路径前缀区分 container.* 与 item.* */
const BoundsFigure: FC<BoundsFigureProps> = props => {
  const { lang = 'zh' } = props;
  const t = boundsFigureI18n[lang];

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      {/* 左侧：容器两层边界 */}
      <Node
        style={{ stroke: 'none', fill: 'none', font: { size: 14 } }}
        position={[130, -24]}
        text={t.containerTitle}
      />
      <Rectangle corner1={[0, 0]} width={260} height={140} style={{ stroke: 'currentColor' }} />
      <Node
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'gray' }}
        position={[130, 14]}
        text={t.containerAlloc}
      />
      <Rectangle corner1={[28, 32]} width={204} height={80} style={{ stroke: 'dodgerblue', dashPattern: [4, 3] }} />
      <Node
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'dodgerblue' }}
        position={[130, 72]}
        text={t.containerContent}
      />
      <Node
        style={{ stroke: 'none', fill: 'none', font: { size: 11 }, textColor: 'gray' }}
        position={[130, 126]}
        text={t.padding}
      />

      {/* 右侧：子项四类边界 */}
      <Node style={{ stroke: 'none', fill: 'none', font: { size: 14 } }} position={[458, -24]} text={t.itemTitle} />
      <Rectangle
        corner1={[316, 0]}
        width={284}
        height={140}
        style={{ stroke: 'gray', dashPattern: [1, 4], lineCap: 'round' }}
      />
      <Node
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'gray' }}
        position={[458, 13]}
        text={t.marginBounds}
      />
      <Rectangle corner1={[340, 28]} width={236} height={92} style={{ stroke: 'dodgerblue', dashPattern: [4, 3] }} />
      <Node
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'dodgerblue' }}
        position={[458, 41]}
        text={t.slotBounds}
      />
      {/* 真实分配边界比槽位更窄，体现固定几何不必填满槽位 */}
      <Rectangle corner1={[368, 58]} width={180} height={42} style={{ stroke: 'currentColor' }} />
      <Node style={{ stroke: 'none', fill: 'none', font: { size: 12 } }} position={[458, 79]} text={t.itemAlloc} />
      {/* 视觉包络因粗描边或阴影略大于真实分配边界 */}
      <Rectangle corner1={[360, 51]} width={196} height={56} style={{ stroke: 'darkorange', dashPattern: [3, 2] }} />
      {/* 引导线将 item.visualBounds 标签清晰指向橙色虚线框外沿，避免落在 marginBounds 区域引起误读 */}
      <Draw
        way={[
          [458, 148],
          [458, 108],
        ]}
        arrow="->"
        style={{ stroke: 'darkorange', dashPattern: [3, 2] }}
      />
      <Node
        style={{ stroke: 'none', fill: 'none', font: { size: 12 }, textColor: 'darkorange' }}
        position={[458, 160]}
        text={t.visualBounds}
      />
    </Layout>
  );
};

export default BoundsFigure;
