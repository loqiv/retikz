import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { lineageImportFlowI18n } from './lineage-import-flow.i18n';

/** 异步多阶段血缘去重与净化流程图的语言参数 */
export type LineageImportFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 横向展示本地阶段旁路与外部阶段经前缀去重后共同进入净化与分发的完整链路 */
const LineageImportFlow: FC<LineageImportFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = lineageImportFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="lineage-import-flow" kind="linear" direction="right" gap={28} align="center">
        <FlowLayout id="col-sources" kind="linear" direction="down" gap={18} align="start">
          <FlowNodes items={[{ id: 'local', style: logicFigureNodeStyle.secondary, text: lines(t.local) }]} />
          <FlowLayout id="row-ext" kind="linear" direction="right" gap={24} align="center">
            <FlowNodes
              items={[
                { id: 'ext', text: lines(t.ext) },
                { id: 'dedup', style: logicFigureNodeStyle.important, text: lines(t.dedup) },
              ]}
            />
          </FlowLayout>
        </FlowLayout>

        <FlowLayout
          id="col-sanitize"
          kind="linear"
          direction="down"
          gap={22}
          align="center"
          excludeFromBounds={['rules']}
        >
          <FlowNodes
            items={[
              { id: 'sanitize', style: logicFigureNodeStyle.important, text: lines(t.sanitize) },
              { id: 'rules', style: logicFigureNodeStyle.secondary, text: lines(t.rules) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'emit', style: logicFigureNodeStyle.importantData, text: lines(t.emit) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'ext', target: 'dedup' },
          {
            source: { id: 'local', side: 'right' },
            target: { id: 'sanitize', side: 'left', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'dedup', side: 'right' },
            target: { id: 'sanitize', side: 'left', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          { source: 'sanitize', target: 'emit' },
          {
            source: { id: 'rules', side: 'top' },
            target: { id: 'sanitize', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default LineageImportFlow;
