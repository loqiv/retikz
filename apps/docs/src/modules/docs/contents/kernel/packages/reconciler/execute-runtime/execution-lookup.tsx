import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { executionLookupI18n } from './execution-lookup.i18n';

/** 名称与坐标示意图的显示语言 */
export type ExecutionLookupProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示局部几何投影与同名绑定的压栈遮蔽及弹栈恢复 */
const ExecutionLookup: FC<ExecutionLookupProps> = props => {
  const { lang = 'zh' } = props;
  const t = executionLookupI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="execution-lookup" kind="linear" direction="right" gap={20} align="center">
        <FlowNodes
          items={[
            { id: 'local', text: lines(t.local) },
            { id: 'global', text: lines(t.global) },
          ]}
        />

        <FlowGroup
          id="frame-group"
          caption={{
            side: 'top',
            title: { text: t.frameGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="frame-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'inner', text: lines(t.inner), style: logicFigureNodeStyle.important },
                { id: 'path', text: lines(t.path), style: logicFigureNodeStyle.important },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowNodes items={[{ id: 'outer', text: lines(t.outer), style: logicFigureNodeStyle.secondary }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'local', target: 'global' },
          { source: 'global', target: 'frame-group' },
          { source: 'inner', target: 'path' },
          { source: 'frame-group', target: 'outer' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ExecutionLookup;
