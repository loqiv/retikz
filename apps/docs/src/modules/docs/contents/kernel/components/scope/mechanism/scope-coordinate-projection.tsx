import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeCoordinateProjectionI18n } from './scope-coordinate-projection.i18n';

/** 坐标换算流程的语言 */
export type ScopeCoordinateProjectionProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示画布坐标经 toLocal 换算为局部坐标、叠加 Scope 偏移后再经 toWorld 换回画布坐标 */
const ScopeCoordinateProjection: FC<ScopeCoordinateProjectionProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopeCoordinateProjectionI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="coordinate-actions" kind="linear" direction="right" align="center">
        <FlowNodes items={[{ id: 'inverse', text: lines(t.inverse) }]} />

        <FlowLayout
          id="offset-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['local-offset']}
        >
          <FlowNodes
            items={[
              { id: 'add', text: lines(t.add), style: logicFigureNodeStyle.important },
              { id: 'local-offset', text: lines(t.offset), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'forward', text: lines(t.forward) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'inverse', target: 'add' },
          { source: 'add', target: 'forward' },
          { source: 'local-offset', target: 'add', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeCoordinateProjection;
