import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { updateOverviewI18n } from './update-overview.i18n';

/** 三条更新路径分流图的显示语言 */
export type UpdateOverviewProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示宿主更新按变化类型分流到刷新目标、局部批次或完整替换，并汇入原子提交 */
const UpdateOverview: FC<UpdateOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = updateOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="update-overview" kind="linear" direction="right" gap={32} align="center">
        <FlowNodes items={[{ id: 'trigger', text: lines(t.trigger) }]} />

        <FlowLayout id="paths" kind="linear" direction="down" gap={14} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'target-only', text: lines(t.targetOnly), style: logicFigureNodeStyle.secondary },
              { id: 'batch', text: lines(t.batch), style: logicFigureNodeStyle.important },
              { id: 'replace', text: lines(t.replace) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'commit', text: lines(t.commit), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'trigger', target: 'target-only', routing: { kind: '|-' }, style: logicFigureEdgeStyle.secondary },
          { source: 'trigger', target: 'batch' },
          { source: 'trigger', target: 'replace', routing: { kind: '|-' } },
          { source: 'target-only', target: 'commit', routing: { kind: '-|' }, style: logicFigureEdgeStyle.secondary },
          { source: 'batch', target: 'commit' },
          { source: 'replace', target: 'commit', routing: { kind: '-|' } },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default UpdateOverview;
