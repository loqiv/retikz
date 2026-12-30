import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { pathResolveFlowI18n } from './path-resolve-flow.i18n';

/** resolvePath 概念流程图的语言 */
export type PathResolveFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 resolvePath 四步概念主链、各步外部来源依赖与核心步骤 */
const PathResolveFlow: FC<PathResolveFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = pathResolveFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="path-resolve-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowLayout
          id="col-policy"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-theme']}
        >
          <FlowNodes
            items={[
              { id: 'src-theme', text: lines(t.srcTheme), style: logicFigureNodeStyle.secondary },
              { id: 'style-policy', text: lines(t.stylePolicy), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-def"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-path-reg']}
        >
          <FlowNodes
            items={[
              { id: 'src-path-reg', text: lines(t.srcPathReg), style: logicFigureNodeStyle.secondary },
              { id: 'bind-def', text: lines(t.bindDef), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-canon"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-paint']}
        >
          <FlowNodes
            items={[
              { id: 'src-paint', text: lines(t.srcPaint), style: logicFigureNodeStyle.secondary },
              { id: 'canon-paint', text: lines(t.canonPaint) },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-decor"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-decor-reg']}
        >
          <FlowNodes
            items={[
              { id: 'src-decor-reg', text: lines(t.srcDecorReg), style: logicFigureNodeStyle.secondary },
              { id: 'bind-decor', text: lines(t.bindDecor), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'src-theme', side: 'bottom' },
            target: { id: 'style-policy', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'src-path-reg', side: 'bottom' },
            target: { id: 'bind-def', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'src-paint', side: 'bottom' },
            target: { id: 'canon-paint', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'src-decor-reg', side: 'bottom' },
            target: { id: 'bind-decor', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'style-policy', target: 'bind-def' },
          { source: 'bind-def', target: 'canon-paint' },
          { source: 'canon-paint', target: 'bind-decor' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PathResolveFlow;
