import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { coordinateResolutionFlowI18n } from './coordinate-resolution-flow.i18n';

/** 坐标点解析与登记流程图的语言 */
export type CoordinateResolutionFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Coordinate 从位置输入、查表求值到登记零尺寸记录并供后续引用的过程 */
const CoordinateResolutionFlow: FC<CoordinateResolutionFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = coordinateResolutionFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="coordinate-stages" kind="linear" direction="right" align="center">
        <FlowNodes items={[{ id: 'read', text: lines(t.read) }]} />

        <FlowLayout
          id="resolve-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['namespace']}
        >
          <FlowNodes
            items={[
              { id: 'resolve', text: lines(t.resolve) },
              { id: 'namespace', text: lines(t.namespace), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes
          items={[
            { id: 'register', text: lines(t.register), style: logicFigureNodeStyle.important },
            { id: 'consume', text: lines(t.consume) },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'read', target: 'resolve' },
          { source: 'namespace', target: 'resolve', style: logicFigureEdgeStyle.secondary },
          { source: 'resolve', target: 'register' },
          { source: 'register', target: 'consume' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CoordinateResolutionFlow;
