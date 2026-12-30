import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { asyncLifecycleFlowI18n } from './async-lifecycle-flow.i18n';

/** 异步执行器三步生命周期图的语言参数 */
export type AsyncLifecycleFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 横向展示 prepare → bind → execute 预检与一次性执行生命周期 */
const AsyncLifecycleFlow: FC<AsyncLifecycleFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = asyncLifecycleFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="async-lifecycle-flow" kind="linear" direction="right" gap={28} align="center">
        <FlowLayout id="col-prep" kind="linear" direction="down" gap={22} align="center" excludeFromBounds={['policy']}>
          <FlowNodes
            items={[
              { id: 'prepare', style: logicFigureNodeStyle.important, text: lines(t.prepare) },
              { id: 'policy', style: logicFigureNodeStyle.secondary, text: lines(t.policy) },
            ]}
          />
        </FlowLayout>

        <FlowNodes
          items={[
            { id: 'plan', style: logicFigureNodeStyle.importantData, text: lines(t.plan) },
            { id: 'bind', style: logicFigureNodeStyle.important, text: lines(t.bind) },
            { id: 'exec', style: logicFigureNodeStyle.importantData, text: lines(t.exec) },
          ]}
        />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'prepare', target: 'plan' },
          { source: 'plan', target: 'bind' },
          { source: 'bind', target: 'exec' },
          {
            source: { id: 'policy', side: 'top' },
            target: { id: 'prepare', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default AsyncLifecycleFlow;
