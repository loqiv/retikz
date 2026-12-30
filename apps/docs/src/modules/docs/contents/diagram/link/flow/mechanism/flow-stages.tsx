import { FlowNodes, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { flowStagesI18n } from './flow-stages.i18n';

/** Flow 阶段图语言 */
export type FlowStagesProps = Readonly<{ lang?: Lang }>;

/** 编译阶段的数据交接 */
const Demo: FC<FlowStagesProps> = props => {
  const { lang = 'zh' } = props;
  const copy = flowStagesI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureFlowProps()}
      layout={{ direction: 'right' }}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowNodes
        items={[
          {
            id: 'source',
            text: [{ text: copy.source }, { text: copy.sourceNote, fill: 'gray' as const, font: { size: 12 } }],
          },
          {
            id: 'resolve',
            text: [{ text: copy.resolve }, { text: copy.resolveNote, fill: 'gray' as const, font: { size: 12 } }],
          },
          {
            id: 'measure',
            text: [{ text: copy.measure }, { text: copy.measureNote, fill: 'gray' as const, font: { size: 12 } }],
          },
          {
            id: 'layout',
            text: [{ text: copy.layout }, { text: copy.layoutNote, fill: 'gray' as const, font: { size: 12 } }],
            style: logicFigureNodeStyle.important,
          },
          {
            id: 'materialize',
            text: [
              { text: copy.materialize },
              { text: copy.materializeNote, fill: 'gray' as const, font: { size: 12 } },
            ],
          },
        ]}
      />
      <FlowEdges
        items={[
          ['source', 'resolve'],
          ['resolve', 'measure'],
          ['measure', 'layout'],
          ['layout', 'materialize'],
        ]}
      />
    </PreviewFlowDiagram>
  );
};
export default Demo;
