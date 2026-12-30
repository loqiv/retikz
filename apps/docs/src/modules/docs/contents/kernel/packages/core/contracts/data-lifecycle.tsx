import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { dataLifecycleI18n } from './data-lifecycle.i18n';

/** Core 四种数据形态演进图的语言 */
export type DataLifecycleProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 InputXxx -> IRXxx -> CanonicalXxx -> CompiledXxx 的演进链路与包边界 */
const DataLifecycle: FC<DataLifecycleProps> = props => {
  const { lang = 'zh' } = props;
  const t = dataLifecycleI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="data-lifecycle" kind="linear" direction="right" gap={44} align="center">
        <FlowLayout
          id="ingress-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['external']}
        >
          <FlowGroup
            id="authoring-group"
            caption={{
              side: 'top',
              title: { text: t.authoringGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="authoring-row" kind="linear" direction="right" align="center">
              <FlowNodes items={[{ id: 'input', text: lines(t.input) }]} />
            </FlowLayout>
          </FlowGroup>
          <FlowNodes items={[{ id: 'external', text: lines(t.external), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowGroup
          id="core-group"
          caption={{
            side: 'top',
            title: { text: t.coreGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="core-row" kind="linear" direction="right" gap={52} align="center">
            <FlowNodes
              items={[
                { id: 'ir', text: lines(t.ir), style: logicFigureNodeStyle.important },
                { id: 'canonical', text: lines(t.canonical) },
                { id: 'compiled', text: lines(t.compiled) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'input', target: 'ir', label: t.normalize },
          {
            source: { id: 'external', side: 'right' },
            target: { id: 'ir', side: 'bottom' },
            routing: { kind: '-|' },
            label: { text: t.validate, position: 0.36 },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'ir', target: 'canonical', label: t.resolve },
          { source: 'canonical', target: 'compiled', label: t.compile },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default DataLifecycle;
