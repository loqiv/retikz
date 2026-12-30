import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { topologyBindingFlowI18n } from './topology-binding-flow.i18n';

/** 拓扑身份绑定流程图的显示语言 */
export type TopologyBindingFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示版本无关 ownerPath 模板如何经 createSceneBindingResolver 绑定为跨版本 SceneIdentity */
const TopologyBindingFlow: FC<TopologyBindingFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = topologyBindingFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="topology-binding-flow" kind="linear" direction="right" gap={22} align="center">
        <FlowGroup
          id="template-group"
          caption={{
            side: 'top',
            title: { text: t.templateGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="template-kinds" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'named', text: lines(t.named) },
                { id: 'candidate', text: lines(t.candidate) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowLayout
          id="resolver-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['revision']}
        >
          <FlowNodes
            items={[
              { id: 'resolver', text: lines(t.resolver), style: logicFigureNodeStyle.important },
              { id: 'revision', text: lines(t.revision), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'topology', text: lines(t.topology), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'template-group', target: 'resolver' },
          {
            source: { id: 'revision', side: 'top' },
            target: { id: 'resolver', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'resolver', target: 'topology' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default TopologyBindingFlow;
