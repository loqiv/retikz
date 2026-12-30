import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { coordinateLookupI18n } from './coordinate-lookup.i18n';

/** lookupReference 引用查询流程图的语言 */
export type CoordinateLookupProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 lookupReference 按读取粒度校验就绪态以及未命中时的可恢复失败路径 */
const CoordinateLookup: FC<CoordinateLookupProps> = props => {
  const { lang = 'zh' } = props;
  const t = coordinateLookupI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureFlowProps()}
      layout={{ direction: 'down' }}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout
        id="coordinate-lookup"
        kind="grid"
        gap={{ row: 20, column: 36 }}
        placements={[
          [null, 'posPath', 'view'],
          ['query', 'boundPath', null],
          [null, 'missPath', 'fail'],
        ]}
      >
        <FlowNodes
          items={[
            { id: 'query', text: lines(t.query), style: logicFigureNodeStyle.important },
            { id: 'posPath', text: lines(t.posPath) },
            { id: 'boundPath', text: lines(t.boundPath) },
            { id: 'missPath', text: lines(t.missPath), style: logicFigureNodeStyle.secondary },
            { id: 'view', text: lines(t.view), style: logicFigureNodeStyle.importantData },
            { id: 'fail', text: lines(t.fail), style: logicFigureNodeStyle.secondary },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'query', target: 'posPath', routing: { kind: '|-' } },
          { source: 'query', target: 'boundPath' },
          {
            source: 'query',
            target: 'missPath',
            routing: { kind: '|-' },
            label: { text: t.missEdge, position: 0.72 },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'posPath', target: 'view' },
          {
            source: 'boundPath',
            target: 'view',
            routing: { kind: '-|' },
            label: { text: t.resolvedEdge, position: 0.28 },
          },
          {
            source: 'boundPath',
            target: 'missPath',
            label: { text: t.placeholderEdge, position: 0.5, side: 'center', gap: 3 },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'missPath', target: 'fail', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CoordinateLookup;
