import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { channelFlowI18n } from './channel-flow.i18n';

/** 通道解析流程图语言 */
export type ChannelFlowProps = { lang?: Lang };

/** 位置绑定进入坐标投影，其余绑定与通道规则汇入解析器 */
const ChannelFlow: FC<ChannelFlowProps> = props => {
  const { lang = 'zh' } = props;
  const text = channelFlowI18n[lang];
  const label = (value: string) =>
    value.split('\n').map((line, index) => ({
      text: line,
      font: { size: index === 0 ? 14 : 12 },
      ...(index === 0 ? {} : { fill: 'gray' as const }),
    }));

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="channels" kind="linear" direction="right">
        <FlowLayout id="inputs" kind="linear" direction="down" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'binding', text: label(text.binding) },
              { id: 'builtin', text: label(text.builtin) },
              { id: 'custom', text: label(text.custom) },
            ]}
          />
        </FlowLayout>
        <FlowLayout id="preparation" kind="linear" direction="down" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'position', text: label(text.position) },
              { id: 'registry', text: label(text.registry) },
            ]}
          />
        </FlowLayout>
        <FlowNodes items={[{ id: 'resolver', text: label(text.resolver), style: logicFigureNodeStyle.important }]} />
        <FlowLayout id="outputs" kind="linear" direction="down" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'delivery', text: label(text.delivery) },
              { id: 'descriptor', text: label(text.descriptor) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'builtin', target: 'registry' },
          { source: 'custom', target: 'registry' },
          { source: 'registry', target: 'resolver' },
          { source: 'binding', target: 'resolver', routing: { kind: '-|' } },
          { source: 'binding', target: 'position' },
          { source: 'resolver', target: 'delivery' },
          { source: 'resolver', target: 'descriptor' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ChannelFlow;
