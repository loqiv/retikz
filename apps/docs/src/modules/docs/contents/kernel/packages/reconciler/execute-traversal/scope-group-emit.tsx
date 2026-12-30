import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeGroupEmitI18n } from './scope-group-emit.i18n';

/** 分组发射与空分组省略流程图的显示语言 */
export type ScopeGroupEmitProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Scope 发布阶段的空分组省略判定、动画绑定、GroupPrimitive 发射与可见边界投影 */
const ScopeGroupEmit: FC<ScopeGroupEmitProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopeGroupEmitI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scope-group-emit" kind="linear" direction="right" gap={20} align="center">
        <FlowLayout id="check-col" kind="linear" direction="down" gap={38} align="center" excludeFromBounds={['prune']}>
          <FlowNodes items={[{ id: 'check', text: lines(t.check), style: logicFigureNodeStyle.important }]} />
          <FlowNodes items={[{ id: 'prune', text: lines(t.prune), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes
          items={[
            { id: 'bind-anim', text: lines(t.bindAnim) },
            { id: 'emit-group', text: lines(t.emitGroup), style: logicFigureNodeStyle.important },
            { id: 'bounds', text: lines(t.bounds) },
          ]}
        />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'check', target: 'bind-anim' },
          { source: 'bind-anim', target: 'emit-group' },
          { source: 'emit-group', target: 'bounds' },
          { source: 'check', target: 'prune', label: { text: t.pruneLabel }, style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeGroupEmit;
