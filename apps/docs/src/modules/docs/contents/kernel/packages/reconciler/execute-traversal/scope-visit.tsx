import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeVisitI18n } from './scope-visit.i18n';

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 一次完整 Scope 访问中的三阶段调用顺序 */
const ScopeVisit: FC<{ lang?: Lang }> = ({ lang = 'zh' }) => {
  const t = scopeVisitI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scope-visit" kind="linear" direction="right" gap={20} align="center">
        <FlowNodes
          items={[
            { id: 'enter', text: lines(t.enter) },
            { id: 'visit', text: lines(t.visit) },
          ]}
        />

        <FlowLayout
          id="reconcile-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['transforms']}
        >
          <FlowGroup
            id="reconcile-group"
            caption={{
              side: 'top',
              title: { text: t.reconcileGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="reconcile-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'layout', text: lines(t.layout) },
                  { id: 'project', text: lines(t.project), style: logicFigureNodeStyle.important },
                  { id: 'paths', text: lines(t.paths), style: logicFigureNodeStyle.important },
                ]}
              />
            </FlowLayout>
          </FlowGroup>

          <FlowNodes items={[{ id: 'transforms', text: lines(t.transforms), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'exit', text: lines(t.exit) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'enter', target: 'visit' },
          { source: 'visit', target: 'reconcile-group' },
          { source: 'layout', target: 'project' },
          { source: 'project', target: 'paths' },
          { source: 'reconcile-group', target: 'exit' },
          {
            source: { id: 'transforms', side: 'top' },
            target: { id: 'reconcile-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeVisit;
