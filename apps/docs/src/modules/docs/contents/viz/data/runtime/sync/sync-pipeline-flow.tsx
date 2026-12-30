import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { syncPipelineFlowI18n } from './sync-pipeline-flow.i18n';

/** 同步执行管线流程图的语言参数 */
export type SyncPipelineFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 横向展示 applyDataTransforms 的输入准备、实现预检、逐阶段执行与终态入库主链 */
const SyncPipelineFlow: FC<SyncPipelineFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = syncPipelineFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="sync-pipeline-flow" kind="linear" direction="right" gap={28} align="center">
        <FlowNodes
          items={[
            { id: 'input', style: logicFigureNodeStyle.importantData, text: lines(t.input) },
            { id: 'check', style: logicFigureNodeStyle.important, text: lines(t.check) },
            { id: 'run', style: logicFigureNodeStyle.important, text: lines(t.run) },
            { id: 'ingest', style: logicFigureNodeStyle.importantData, text: lines(t.ingest) },
          ]}
        />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'input', target: 'check' },
          { source: 'check', target: 'run' },
          { source: 'run', target: 'ingest' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default SyncPipelineFlow;
