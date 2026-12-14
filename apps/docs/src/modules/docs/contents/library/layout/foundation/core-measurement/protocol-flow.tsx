import { FlowEntities, FlowLayout, FlowRelations } from '@retikz/diagram-react/flow';
import { BuiltinRelationRole } from '@retikz/graph';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  LogicFigureEntityKind,
  LogicFigureRelationKind,
  logicFigureGraphProps,
  logicFigureRelationKinds,
} from '@/modules/docs/components/logic-figure';

import { protocolFlowI18n } from './protocol-flow.i18n';

/** Core 测量与布局协议流程图的语言参数 */
export type ProtocolFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 展示 Core 在 contribution 与 layout 两种求值模式下如何协调测量、隔离试算与选中重放 */
const ProtocolFlow: FC<ProtocolFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = protocolFlowI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureGraphProps()}
      relationKinds={logicFigureRelationKinds}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout id="core-protocol-flow" kind="linear" direction="right" align="center" gap={32}>
        <FlowEntities
          items={[
            { id: 'proposal', role: 'activity', text: lines(t.proposal) },
            { id: 'mode', role: 'activity', kind: LogicFigureEntityKind.Important, text: lines(t.mode) },
          ]}
        />

        <FlowLayout id="protocol-branches" kind="linear" direction="down" gap={26} align="start">
          <FlowLayout id="contrib-branch" kind="linear" direction="right" align="center" gap={24}>
            <FlowEntities
              items={[
                { id: 'measure', role: 'activity', text: lines(t.measure) },
                {
                  id: 'contrib-out',
                  role: 'activity',
                  kind: LogicFigureEntityKind.Secondary,
                  text: lines(t.contribOut),
                },
              ]}
            />
          </FlowLayout>

          <FlowLayout id="layout-branch" kind="linear" direction="right" align="center" gap={24}>
            <FlowLayout
              id="probe-col"
              kind="linear"
              direction="down"
              gap={16}
              align="center"
              excludeFromBounds={['unused']}
            >
              <FlowEntities
                items={[
                  { id: 'probe', role: 'activity', text: lines(t.probe) },
                  { id: 'unused', role: 'activity', kind: LogicFigureEntityKind.Secondary, text: lines(t.unused) },
                ]}
              />
            </FlowLayout>

            <FlowEntities
              items={[{ id: 'replay', role: 'activity', kind: LogicFigureEntityKind.Important, text: lines(t.replay) }]}
            />
          </FlowLayout>
        </FlowLayout>
      </FlowLayout>

      <FlowRelations
        items={[
          { source: 'proposal', target: 'mode' },
          { source: 'mode', target: 'measure', label: t.edgeContrib },
          { source: 'measure', target: 'contrib-out' },
          { source: 'mode', target: 'probe', label: t.edgeLayout },
          {
            source: 'probe',
            target: 'unused',
            role: BuiltinRelationRole.Dependency,
            kind: LogicFigureRelationKind.Secondary,
          },
          { source: 'probe', target: 'replay' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ProtocolFlow;
