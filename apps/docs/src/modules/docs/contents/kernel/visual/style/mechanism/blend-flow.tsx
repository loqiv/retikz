import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps } from '@/modules/docs/components/logic-figure';

import { blendFlowI18n } from './blend-flow.i18n';

/** 原理图的语言参数 */
export type BlendFlowProps = { lang?: Lang };

/** 展示本节的实际数据依赖与处理分支 */
const BlendFlow: FC<BlendFlowProps> = props => {
  const { lang = 'zh' } = props;
  const labels = blendFlowI18n[lang];
  const text = (index: number) =>
    labels[index].map((line, row) => ({
      text: line,
      ...(row === 0 ? {} : { fill: 'gray' as const, font: { size: 12 } }),
    }));

  return (
    <PreviewFlowDiagram
      {...logicFigureFlowProps()}
      defaultFlow={{ node: { style: { font: { size: 14 } } } }}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout id="composite-layout" kind="linear" direction="right">
        <FlowLayout id="inputs-layout" kind="linear" direction="down" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'source', text: text(0) },
              { id: 'backdrop', text: text(1) },
            ]}
          />
        </FlowLayout>
        <FlowLayout id="operations-layout" kind="linear" direction="down" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'blend', text: text(2) },
              { id: 'alpha', text: text(3) },
              { id: 'result', text: text(4) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'source', target: 'blend' },
          { source: 'backdrop', target: 'blend' },
          { source: 'source', target: 'alpha' },
          { source: 'backdrop', target: 'alpha' },
          { source: 'blend', target: 'alpha' },
          { source: 'alpha', target: 'result' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};
export default BlendFlow;
