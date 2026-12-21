import { Draw, Layout } from '@retikz/react';
import { Array } from '@retikz/standard-react/collection';
import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { provenanceSymbolFlowI18n } from './provenance-symbol-flow.i18n';

/** 来源 Symbol 在行变换与聚合中的传播快照图参数 */
export type ProvenanceSymbolFlowProps = Readonly<{ lang?: Lang }>;

/** 用 Array 数据结构快照展示 SOURCE_INDEX 到 SOURCE_INDICES 再到重绑定剥离的演进 */
const ProvenanceSymbolFlow: FC<ProvenanceSymbolFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = provenanceSymbolFlowI18n[lang];

  return (
    <Layout style={{ maxWidth: '100%', height: 'auto' }}>
      <Array
        position={[80, 28]}
        label={{ text: t.s0, position: 'top', opacity: 0.85, font: { size: 12 } }}
        items={[
          { id: 'r-0', content: t.r0, style: { fill: 'dodgerblue' } },
          { id: 'r-1', content: t.r1, style: { fill: 'darkorange' } },
          { id: 'r-2', content: t.r2, style: { fill: 'dodgerblue' } },
        ]}
        defaultCell={{
          style: { font: { size: 12 }, textColor: 'currentColor' },
          layout: { width: 152, height: 34, padding: 0 },
        }}
      />

      <Array
        position={[80, 122]}
        label={{ text: t.s1, position: 'right', opacity: 0.85, font: { size: 12 } }}
        items={[
          { id: 'g-0', content: t.g0, style: { fill: 'dodgerblue' } },
          { id: 'g-1', content: t.g1, style: { fill: 'darkorange' } },
        ]}
        defaultCell={{
          style: { font: { size: 12 }, textColor: 'currentColor' },
          layout: { width: 176, height: 34, padding: 0 },
        }}
      />

      <Array
        position={[80, 214]}
        label={{ text: t.s2, position: 'bottom', opacity: 0.85, font: { size: 12 } }}
        items={[
          { id: 'c-0', content: t.c0 },
          { id: 'c-1', content: t.c1 },
        ]}
        defaultCell={{
          style: { font: { size: 12 }, textColor: 'currentColor' },
          layout: { width: 176, height: 34, padding: 0 },
        }}
      />

      <Draw
        way={[
          'r-0.bottom',
          { label: { text: t.eGroup, side: 'left', textColor: 'gray', font: { size: 11 } } },
          { verticalTo: 'g-0.top' },
        ]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
      <Draw way={['r-2.bottom', '|-|', 'g-0.top']} arrow="->" style={{ stroke: 'gray', dashPattern: [4, 3] }} />
      <Draw
        way={[
          'g-0.bottom',
          { label: { text: t.eStrip, side: 'right', textColor: 'gray', font: { size: 11 } } },
          { verticalTo: 'c-0.top' },
        ]}
        arrow="->"
        style={{ stroke: 'gray' }}
      />
    </Layout>
  );
};

export default ProvenanceSymbolFlow;
