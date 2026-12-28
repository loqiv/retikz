import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { flowI18n } from './pattern-flow.i18n';

/** 流程图的语言参数 */
export type VisualFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示图案从规格解析、注册表查表生成重复单元到去重入资源表与后端渲染的过程 */
const VisualFlow: FC<VisualFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = flowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="pattern-pipeline" kind="linear" direction="right" align="center">
        <FlowNodes items={[{ id: 'spec', text: lines(t.spec) }]} />

        <FlowLayout
          id="emit-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['registry']}
        >
          <FlowNodes
            items={[
              { id: 'emit', text: lines(t.emit), style: logicFigureNodeStyle.important },
              { id: 'registry', text: lines(t.registry), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes
          items={[
            { id: 'resource', text: lines(t.resource) },
            { id: 'render', text: lines(t.render) },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'spec', target: 'emit' },
          { source: 'registry', target: 'emit', style: logicFigureEdgeStyle.secondary },
          { source: 'emit', target: 'resource' },
          { source: 'resource', target: 'render' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default VisualFlow;
