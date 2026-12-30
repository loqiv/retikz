import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { texLowerCacheI18n } from './tex-lower-cache.i18n';

export type TexLowerCacheProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 使用 2×3 满格 Grid 展示单 lowerer 的缓存命中、确定性回写与瞬态异常跳过 */
const TexLowerCache: FC<TexLowerCacheProps> = props => {
  const { lang = 'zh' } = props;
  const t = texLowerCacheI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout
        kind="grid"
        id="cache"
        gap={{ row: 32, column: 28 }}
        placements={[
          ['tex-request', 'cache-lookup', 'cached-content'],
          ['transient-error', 'mathjax-processing', 'deterministic-result'],
        ]}
      >
        <FlowNodes
          items={[
            { id: 'tex-request', text: lines(t.request) },
            { id: 'cache-lookup', text: lines(t.lookup) },
            { id: 'cached-content', text: lines(t.cacheStore), style: logicFigureNodeStyle.important },
          ]}
        />
        <FlowNodes
          items={[
            { id: 'transient-error', text: lines(t.transient), style: logicFigureNodeStyle.secondary },
            { id: 'mathjax-processing', text: lines(t.convert), style: logicFigureNodeStyle.important },
            { id: 'deterministic-result', text: lines(t.deterministic) },
          ]}
        />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'tex-request', target: 'cache-lookup' },
          {
            source: 'cache-lookup',
            target: 'cached-content',
            label: { text: t.edgeHit, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: 'cache-lookup',
            target: 'mathjax-processing',
            label: { text: t.edgeMiss, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: 'mathjax-processing',
            target: 'deterministic-result',
            label: { text: t.edgeCacheable, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: 'deterministic-result',
            target: 'cached-content',
            label: { text: t.edgeWrite, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: 'mathjax-processing',
            target: 'transient-error',
            label: { text: t.edgeThrow, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default TexLowerCache;
