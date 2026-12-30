import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps } from '@/modules/docs/components/logic-figure';

import { channelOverviewI18n } from './channel-overview.i18n';

/** 总览图语言 */
export type ChannelOverviewProps = { lang?: Lang };
/** 同一次映射分别服务属性交付与图例说明 */
const ChannelOverview: FC<ChannelOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const text = (index: number) =>
    channelOverviewI18n[lang][index].map((line, row) => ({
      text: line,
      ...(row ? { fill: 'gray' as const, font: { size: 12 } } : {}),
    }));
  return (
    <PreviewFlowDiagram
      {...logicFigureFlowProps()}
      defaultFlow={{ node: { style: { font: { size: 14 } } } }}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout id="overview" kind="linear" direction="right">
        <FlowNodes
          items={[
            { id: 'input', text: text(0) },
            { id: 'resolve', text: text(1) },
          ]}
        />
        <FlowLayout id="outputs" kind="linear" direction="down" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'delivery', text: text(2) },
              { id: 'descriptor', text: text(3) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'input', target: 'resolve' },
          { source: 'resolve', target: 'delivery' },
          { source: 'resolve', target: 'descriptor' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};
export default ChannelOverview;
