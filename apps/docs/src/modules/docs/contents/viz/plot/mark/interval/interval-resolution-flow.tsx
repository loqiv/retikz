import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { intervalResolutionFlowI18n } from './interval-resolution-flow.i18n';

/** 区间图元解析流程图语言 */
export type IntervalResolutionFlowProps = { lang?: Lang };

/** 区间图元从输入到 Node 与 Scene 的解析主线 */
const IntervalResolutionFlow: FC<IntervalResolutionFlowProps> = props => {
  const { lang = 'zh' } = props;
  const text = intervalResolutionFlowI18n[lang];
  const label = (value: string) =>
    value.split('\n').map((line, index) => ({
      text: line,
      font: { size: index === 0 ? 14 : 12 },
      ...(index === 0 ? {} : { fill: 'gray' as const }),
    }));

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="interval-resolution" kind="linear" direction="down" containerWidth="match-largest">
        <FlowLayout id="prepare" kind="linear" direction="right" itemWidth="fill">
          <FlowNodes
            items={[
              { id: 'group', text: label(text.group) },
              { id: 'segment', text: label(text.segment) },
              { id: 'project', text: label(text.project) },
            ]}
          />
        </FlowLayout>
        <FlowLayout id="draw" kind="linear" direction="right" itemWidth="fill">
          <FlowNodes
            items={[
              { id: 'connect', text: label(text.connect), style: logicFigureNodeStyle.important },
              { id: 'lower', text: label(text.lower) },
              { id: 'render', text: label(text.render) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'group', target: 'segment' },
          { source: 'segment', target: 'project' },
          { source: 'project', target: 'connect', routing: { kind: 'orthogonal' } },
          { source: 'connect', target: 'lower' },
          { source: 'lower', target: 'render' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default IntervalResolutionFlow;
