import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { connectionCompileFigureI18n } from './connection-compile-figure.i18n';

export type ConnectionCompileFigureProps = { lang?: Lang };

/** 仅展示 Chain 连接关系到 Core 路径的转换 */
const ConnectionCompileFigure: FC<ConnectionCompileFigureProps> = props => {
  const { lang = 'zh' } = props;
  const t = connectionCompileFigureI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="compilation" kind="linear" direction="right" align="center">
        <FlowNodes
          items={t.map((text, step) => ({
            id: `c${step}`,
            ...(step === 2 ? { style: logicFigureNodeStyle.important } : {}),
            text: text.split('\n').map((line, index) => ({
              text: line,
              font: { size: index === 0 ? 13 : 11 },
              ...(index === 0 ? {} : { fill: 'gray' as const }),
            })),
          }))}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'c0', target: 'c1' },
          { source: 'c1', target: 'c2' },
          { source: 'c2', target: 'c3' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ConnectionCompileFigure;
