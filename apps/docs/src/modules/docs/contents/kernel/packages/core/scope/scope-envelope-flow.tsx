import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeEnvelopeFlowI18n } from './scope-envelope-flow.i18n';

/** Scope 子布局包络聚合与向上汇报流程图的语言 */
export type ScopeEnvelopeFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Scope 子布局包络的跳过旁路、矩形/圆形聚合分支及具名/匿名向上汇报规则 */
const ScopeEnvelopeFlow: FC<ScopeEnvelopeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopeEnvelopeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scope-envelope-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="env-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['skip-env']}
        >
          <FlowNodes items={[{ id: 'skip-env', text: lines(t.skipEnv), style: logicFigureNodeStyle.secondary }]} />
          <FlowGroup
            id="env-group"
            caption={{
              side: 'top',
              title: { text: t.envGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="env-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'rect-lane', text: lines(t.rectLane), style: logicFigureNodeStyle.important },
                  { id: 'circle-lane', text: lines(t.circleLane) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
        </FlowLayout>

        <FlowNodes items={[{ id: 'env-out', text: lines(t.envOut), style: logicFigureNodeStyle.important }]} />

        <FlowGroup
          id="publish-group"
          caption={{
            side: 'top',
            title: { text: t.publishGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="publish-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'named', text: lines(t.named), style: logicFigureNodeStyle.important },
                { id: 'anon', text: lines(t.anon) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'entry', side: 'top' },
            target: { id: 'skip-env', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'entry', target: 'env-group' },
          {
            source: { id: 'skip-env', side: 'right' },
            target: { id: 'env-out', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'env-group', target: 'env-out' },
          { source: 'env-out', target: 'publish-group' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeEnvelopeFlow;
