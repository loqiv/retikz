import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureNodeStyle, logicFigureFlowProps } from '@/modules/docs/components/logic-figure';

import { computationChainI18n } from './computation-chain.i18n';

/** 变换链示意图语言参数 */
export type ComputationChainProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 从左到右展示多个变换的整链校验与两种结果 */
const ComputationChain: FC<ComputationChainProps> = props => {
  const { lang = 'zh' } = props;
  const t = computationChainI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="validation" kind="linear" direction="right" align="center" gap={28}>
        <FlowGroup
          id="transform-chain"
          caption={{
            side: 'top',
            title: { text: t.groupCaption, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="transforms" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'transform-1', text: [{ text: 'transform 1', font: { size: 13 } }] },
                { id: 'transform-2', text: [{ text: 'transform 2', font: { size: 13 } }] },
                { id: 'transform-n', text: [{ text: 'transform n', font: { size: 13 } }] },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowNodes
          items={[
            {
              id: 'check',
              style: logicFigureNodeStyle.important,
              text: lines(t.check),
            },
          ]}
        />

        <FlowLayout id="outcomes" kind="linear" direction="down" gap={16} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'pass', text: lines(t.pass), style: logicFigureNodeStyle.success },
              { id: 'error', text: lines(t.error), style: logicFigureNodeStyle.error },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'transform-chain', target: 'check' },
          {
            source: { id: 'check', side: 'right', overlap: 'separate' },
            target: { id: 'pass', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'check', side: 'right', overlap: 'separate' },
            target: { id: 'error', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ComputationChain;
