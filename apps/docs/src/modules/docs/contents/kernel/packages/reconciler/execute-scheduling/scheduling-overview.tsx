import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { schedulingOverviewI18n } from './scheduling-overview.i18n';

/** 调度图的显示语言 */
export type SchedulingOverviewProps = { lang?: Lang };

const lines = (title: string, subtitle: string) => [
  { text: title, font: { size: 13 } },
  { text: subtitle, font: { size: 11 }, fill: 'gray' as const },
];

/** 展示完整场景声明到编译快照的执行顺序 */
const SchedulingOverview: FC<SchedulingOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const labels = schedulingOverviewI18n[lang];
  const stages = [
    { id: 'input', member: 'SceneReconciler.mount' },
    { id: 'runtime', member: 'createCompileRuntime' },
    { id: 'tree', member: 'assembleCompileSubtree', important: true },
    { id: 'snapshot', member: 'finalizeSceneCompilation' },
  ] as const;
  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scheduling-overview" kind="linear" direction="right" gap={24} align="center">
        <FlowNodes
          items={stages.map(stage => ({
            id: stage.id,
            text: lines(labels[stage.id], stage.member),
            ...('important' in stage ? { style: logicFigureNodeStyle.important } : {}),
          }))}
        />
      </FlowLayout>
      <FlowEdges
        items={stages.slice(1).map((target, i) => ({ source: { id: stages[i].id }, target: { id: target.id } }))}
      />
    </PreviewFlowDiagram>
  );
};

export default SchedulingOverview;
