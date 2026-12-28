import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps } from '@/modules/docs/components/logic-figure';

import { axisTickGridFlowI18n } from './axis-tick-grid-flow.i18n';

/** 流程图语言 */
export type AxisTickGridFlowProps = { lang?: Lang };
/** 展示辅助组件的真实解析与输出关系 */
const Diagram: FC<AxisTickGridFlowProps> = props => {
  const { lang = 'zh' } = props;
  const text = axisTickGridFlowI18n[lang];
  const label = (value: string) =>
    value.split('\n').map((line, index) => ({
      text: line,
      font: { size: index === 0 ? 14 : 12 },
      ...(index === 0 ? {} : { fill: 'gray' as const }),
    }));
  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="rows" kind="linear" direction="down" containerWidth="match-largest">
        <FlowLayout id="row-0" kind="linear" direction="right" itemWidth="fill">
          <FlowNodes
            items={[
              { id: 'source', text: label(text.source) },
              { id: 'candidate', text: label(text.candidate) },
              { id: 'visible', text: label(text.visible) },
            ]}
          />
        </FlowLayout>
        <FlowLayout id="row-1" kind="linear" direction="right" itemWidth="fill">
          <FlowNodes
            items={[
              { id: 'grid', text: label(text.grid) },
              { id: 'major', text: label(text.major) },
              { id: 'minor', text: label(text.minor) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'source', target: 'candidate', routing: { kind: 'orthogonal', cornerRadius: 0 } },
          { source: 'candidate', target: 'visible', routing: { kind: 'orthogonal', cornerRadius: 0 } },
          { source: 'visible', target: 'grid', routing: { kind: 'orthogonal', cornerRadius: 0 } },
          { source: 'grid', target: 'major', routing: { kind: 'orthogonal', cornerRadius: 0 } },
          { source: 'major', target: 'minor', routing: { kind: 'orthogonal', cornerRadius: 0 } },
        ]}
      />
    </PreviewFlowDiagram>
  );
};
export default Diagram;
