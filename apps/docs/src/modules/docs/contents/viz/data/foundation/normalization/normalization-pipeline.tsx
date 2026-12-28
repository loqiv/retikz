import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { normalizationPipelineI18n } from './normalization-pipeline.i18n';

/** 字段归一化流水线图的语言参数 */
export type NormalizationPipelineProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示从原始数据行经四阶段解析到规范 DataView 的完整流水线 */
const NormalizationPipeline: FC<NormalizationPipelineProps> = props => {
  const { lang = 'zh' } = props;
  const t = normalizationPipelineI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="normalization-pipeline" kind="linear" direction="right" align="center">
        <FlowLayout
          id="col-types"
          kind="linear"
          direction="down"
          gap={24}
          align="center"
          excludeFromBounds={['s-model']}
        >
          <FlowNodes
            items={[
              { id: 'types', text: lines(t.types) },
              { id: 's-model', style: logicFigureNodeStyle.secondary, text: lines(t.srcModel) },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-formats"
          kind="linear"
          direction="down"
          gap={24}
          align="center"
          excludeFromBounds={['s-format']}
        >
          <FlowNodes
            items={[
              { id: 'formats', text: lines(t.formats) },
              { id: 's-format', style: logicFigureNodeStyle.secondary, text: lines(t.srcFormat) },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-resolver"
          kind="linear"
          direction="down"
          gap={24}
          align="center"
          excludeFromBounds={['s-resolver']}
        >
          <FlowNodes
            items={[
              { id: 'resolver', text: lines(t.resolver) },
              { id: 's-resolver', style: logicFigureNodeStyle.secondary, text: lines(t.srcResolver) },
            ]}
          />
        </FlowLayout>

        <FlowLayout id="col-rows" kind="linear" direction="down" gap={24} align="center" excludeFromBounds={['s-map']}>
          <FlowNodes
            items={[
              { id: 'rows', style: logicFigureNodeStyle.important, text: lines(t.rows) },
              { id: 's-map', style: logicFigureNodeStyle.secondary, text: lines(t.srcMap) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'view', style: logicFigureNodeStyle.importantData, text: lines(t.view) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'types', target: 'formats' },
          { source: 'formats', target: 'resolver' },
          { source: 'resolver', target: 'rows' },
          { source: 'rows', target: 'view' },
          {
            source: { id: 's-model', side: 'top' },
            target: { id: 'types', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 's-format', side: 'top' },
            target: { id: 'formats', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 's-resolver', side: 'top' },
            target: { id: 'resolver', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 's-map', side: 'top' },
            target: { id: 'rows', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default NormalizationPipeline;
