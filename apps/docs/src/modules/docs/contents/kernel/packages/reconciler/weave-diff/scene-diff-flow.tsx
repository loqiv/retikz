import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { sceneDiffFlowI18n } from './scene-diff-flow.i18n';

/** Weave 场景补丁差分流程图的语言 */
export type SceneDiffFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 WeaveSceneOutput 从 prepareRetained 快路径、collectRegion 到 LIS 通用差分产出 SceneCommit 的过程 */
const SceneDiffFlow: FC<SceneDiffFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = sceneDiffFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scene-diff-flow" kind="linear" direction="right" gap={20} align="center">
        <FlowNodes items={[{ id: 'changed', text: lines(t.changed) }]} />

        <FlowGroup
          id="tier-group"
          caption={{
            side: 'top',
            title: { text: t.tierGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="tier-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'retained', text: lines(t.retained), style: logicFigureNodeStyle.secondary },
                { id: 'region', text: lines(t.region), style: logicFigureNodeStyle.secondary },
                { id: 'collect', text: lines(t.collect), style: logicFigureNodeStyle.important },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowNodes
          items={[
            { id: 'lis', text: lines(t.lis), style: logicFigureNodeStyle.important },
            { id: 'commit', text: lines(t.commit) },
          ]}
        />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'changed', side: 'top' },
            target: { id: 'retained', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'changed', target: 'region', style: logicFigureEdgeStyle.secondary },
          {
            source: { id: 'changed', side: 'bottom' },
            target: { id: 'collect', side: 'left' },
            routing: { kind: '|-' },
          },
          {
            source: { id: 'retained', side: 'right' },
            target: { id: 'commit', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'region', target: 'lis', style: logicFigureEdgeStyle.secondary },
          {
            source: { id: 'collect', side: 'right' },
            target: { id: 'lis', side: 'bottom' },
            routing: { kind: '-|' },
          },
          { source: 'lis', target: 'commit' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default SceneDiffFlow;
