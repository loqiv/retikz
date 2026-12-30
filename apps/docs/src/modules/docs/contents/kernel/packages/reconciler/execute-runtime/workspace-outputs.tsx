import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { workspaceOutputsI18n } from './workspace-outputs.i18n';

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示工作区三类产物（连接面缓存、资源表、诊断）各自在编译中的去向 */
const WorkspaceOutputs: FC<{ lang?: Lang }> = props => {
  const { lang = 'zh' } = props;
  const t = workspaceOutputsI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="workspace-outputs" kind="linear" direction="right" gap={28} align="center">
        <FlowGroup
          id="ws-group"
          caption={{
            side: 'top',
            title: { text: t.wsGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="ws-sources" kind="linear" direction="down" gap={12} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'boundary', text: lines(t.boundary) },
                { id: 'resources', text: lines(t.resources) },
                { id: 'warnings', text: lines(t.warnings) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowLayout id="ws-targets" kind="linear" direction="down" gap={12} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'point', text: lines(t.point), style: logicFigureNodeStyle.secondary },
              { id: 'scene', text: lines(t.scene), style: logicFigureNodeStyle.important },
              { id: 'snapshot', text: lines(t.snapshot), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'boundary', target: 'point' },
          { source: 'resources', target: 'scene' },
          { source: 'warnings', target: 'snapshot' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default WorkspaceOutputs;
