import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { computationChainI18n } from './computation-chain.i18n';

/** 变换链示意图语言参数 */
export type DemoProps = { lang?: Lang };

/** 从左到右展示多个变换的整链校验与两种结果 */
const Demo: FC<DemoProps> = props => {
  const { lang = 'zh' } = props;
  const text = computationChainI18n[lang];
  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()}>
      <FlowLayout id="validation" kind="linear" direction="right" align="center">
        <FlowLayout id="transforms" kind="linear" direction="down" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'transform-1', text: 'transform 1' },
              { id: 'transform-2', text: 'transform 2' },
              { id: 'transform-n', text: 'transform n' },
            ]}
          />
        </FlowLayout>
        <FlowNodes
          items={[
            { id: 'check', text: [{ text: text.check }, { text: text.detail, fill: 'gray', font: { size: 12 } }] },
          ]}
        />
        <FlowLayout id="outcomes" kind="linear" direction="down" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'pass', text: text.pass, style: logicFigureNodeStyle.success },
              { id: 'error', text: text.error, style: logicFigureNodeStyle.error },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'transform-1', target: 'check' },
          { source: 'transform-2', target: 'check' },
          { source: 'transform-n', target: 'check' },
          { source: 'check', target: 'pass', label: text.valid },
          { source: 'check', target: 'error', label: text.invalid },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default Demo;
