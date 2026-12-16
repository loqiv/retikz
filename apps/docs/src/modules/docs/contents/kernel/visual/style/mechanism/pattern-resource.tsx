import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps } from '@/modules/docs/components/logic-figure';

import { resourceI18n } from './pattern-resource.i18n';

/** 资源共享图参数 */
export type PatternResourceProps = { lang?: Lang };

/** 展示两个消费方指向同一个资源 */
const PatternResource: FC<PatternResourceProps> = props => {
  const { lang = 'zh' } = props;
  const text = resourceI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureFlowProps()}
      layout={{ direction: 'right' }}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout id="resource" kind="linear" direction="right">
        <FlowLayout id="consumers" kind="linear" direction="down" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'node', text: text[0] },
              { id: 'path', text: text[1] },
            ]}
          />
        </FlowLayout>
        <FlowNodes
          items={[
            { id: 'paint', text: text[2] },
            { id: 'render', text: text[3] },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'node', target: 'paint' },
          { source: 'path', target: 'paint' },
          { source: 'paint', target: 'render' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};
export default PatternResource;
