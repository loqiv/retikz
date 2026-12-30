import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeClipResourceI18n } from './scope-clip-resource.i18n';

/** 裁剪流程图的语言 */
export type ScopeClipResourceProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示裁剪声明经统一注册表 lower 为路径，去重登记资源并挂接到 Scene 分组 */
const ScopeClipResource: FC<ScopeClipResourceProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopeClipResourceI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="clip-stages" kind="linear" direction="right" align="center">
        <FlowNodes items={[{ id: 'schema', text: lines(t.schema) }]} />

        <FlowLayout
          id="lower-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['registry']}
        >
          <FlowNodes
            items={[
              { id: 'lower', text: lines(t.lower), style: logicFigureNodeStyle.important },
              { id: 'registry', text: lines(t.registry), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes
          items={[
            { id: 'store', text: lines(t.store) },
            { id: 'assemble', text: lines(t.assemble) },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'schema', target: 'lower' },
          { source: 'registry', target: 'lower', style: logicFigureEdgeStyle.secondary },
          { source: 'lower', target: 'store' },
          { source: 'store', target: 'assemble' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeClipResource;
