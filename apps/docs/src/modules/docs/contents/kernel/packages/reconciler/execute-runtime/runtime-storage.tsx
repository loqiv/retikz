import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { runtimeStorageI18n } from './runtime-storage.i18n';

/** 运行环境图的显示语言 */
export type RuntimeStorageProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 区分本次执行读取的只读上下文与写入的三组隔离状态 */
const RuntimeStorage: FC<RuntimeStorageProps> = props => {
  const { lang = 'zh' } = props;
  const t = runtimeStorageI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="runtime-storage" kind="linear" direction="right" gap={24} align="center">
        <FlowGroup
          id="ctx-group"
          caption={{
            side: 'top',
            title: { text: t.ctxGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="ctx-items" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'shared', text: lines(t.shared), style: logicFigureNodeStyle.secondary },
                { id: 'executionCtx', text: lines(t.executionCtx) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowNodes items={[{ id: 'root', text: lines(t.root), style: logicFigureNodeStyle.important }]} />

        <FlowGroup
          id="state-group"
          caption={{
            side: 'top',
            title: { text: t.stateGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="state-items" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'execState', text: lines(t.execState) },
                { id: 'workspace', text: lines(t.workspace) },
                { id: 'composite', text: lines(t.composite) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'ctx-group', target: 'root' },
          { source: 'root', target: 'state-group' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default RuntimeStorage;
