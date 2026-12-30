import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { errorPropagationFlowI18n } from './error-propagation-flow.i18n';

/** 错误码透传与异常包装图的语言参数 */
export type ErrorPropagationFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 RetikzDataError 在算子与变换阶段跨层包装时如何保留细分错误码与定位详情 */
const ErrorPropagationFlow: FC<ErrorPropagationFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = errorPropagationFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="error-propagation-flow" kind="linear" direction="down" gap={28} align="center">
        <FlowLayout id="row-sources" kind="linear" direction="right" gap={24} align="center">
          <FlowNodes
            items={[
              { id: 'inner', style: logicFigureNodeStyle.error, text: lines(t.inner) },
              { id: 'third-party', style: logicFigureNodeStyle.secondary, text: lines(t.thirdParty) },
            ]}
          />
        </FlowLayout>

        <FlowLayout id="main-chain" kind="linear" direction="down" gap={24} align="center" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'boundary', style: logicFigureNodeStyle.important, text: lines(t.boundary) },
              { id: 'stage', style: logicFigureNodeStyle.important, text: lines(t.stage) },
              { id: 'caller', text: lines(t.caller) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'inner', side: 'bottom' },
            target: { id: 'boundary', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'third-party', side: 'bottom' },
            target: { id: 'boundary', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: { id: 'boundary', side: 'bottom' }, target: { id: 'stage', side: 'top' } },
          { source: { id: 'stage', side: 'bottom' }, target: { id: 'caller', side: 'top' } },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ErrorPropagationFlow;
