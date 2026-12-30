import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { resolutionPipelineI18n } from './resolution-pipeline.i18n';

/** 变换链两遍静态解析主链图的语言参数 */
export type ResolutionPipelineProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 横向展示整链 Schema 收窄（第一遍）与逐阶段推进 FieldModel（第二遍）产出 DataTransformResolution 的流程 */
const ResolutionPipeline: FC<ResolutionPipelineProps> = props => {
  const { lang = 'zh' } = props;
  const t = resolutionPipelineI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="resolution-pipeline" kind="linear" direction="right" gap={32} align="center">
        <FlowNodes items={[{ id: 'decls', text: lines(t.decls) }]} />

        <FlowLayout
          id="col-pass1"
          kind="linear"
          direction="down"
          gap={24}
          align="center"
          excludeFromBounds={['tr-reg']}
        >
          <FlowNodes
            items={[
              { id: 'pass1', style: logicFigureNodeStyle.important, text: lines(t.pass1) },
              { id: 'tr-reg', style: logicFigureNodeStyle.secondary, text: lines(t.trReg) },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-pass2"
          kind="linear"
          direction="down"
          gap={24}
          align="center"
          excludeFromBounds={['op-reg']}
        >
          <FlowNodes
            items={[
              { id: 'pass2', style: logicFigureNodeStyle.important, text: lines(t.pass2) },
              { id: 'op-reg', style: logicFigureNodeStyle.secondary, text: lines(t.opReg) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'result', style: logicFigureNodeStyle.importantData, text: lines(t.result) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'decls', target: 'pass1' },
          { source: 'pass1', target: 'pass2' },
          { source: 'pass2', target: 'result' },
          {
            source: { id: 'tr-reg', side: 'top' },
            target: { id: 'pass1', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'op-reg', side: 'top' },
            target: { id: 'pass2', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ResolutionPipeline;
