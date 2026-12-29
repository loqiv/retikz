import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { pathBindTargetsI18n } from './path-bind-targets.i18n';

/** bindPathTargets 流程图的语言 */
export type PathBindTargetsProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 bindPathTargets 的缓存回写短路、相对目标展开、延迟游标边界与编码路径索引 */
const PathBindTargets: FC<PathBindTargetsProps> = props => {
  const { lang = 'zh' } = props;
  const t = pathBindTargetsI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="path-bind-targets" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="bind-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['hit-targets', 'defer']}
        >
          <FlowNodes
            items={[{ id: 'hit-targets', text: lines(t.hitTargets), style: logicFigureNodeStyle.secondary }]}
          />
          <FlowGroup
            id="bind-group"
            caption={{
              side: 'top',
              title: { text: t.bindGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="bind-steps" kind="linear" direction="right" gap={14} align="center">
              <FlowNodes
                items={[
                  { id: 'rel', text: lines(t.rel) },
                  { id: 'resolve', text: lines(t.resolve), style: logicFigureNodeStyle.important },
                  { id: 'index', text: lines(t.index) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
          <FlowNodes items={[{ id: 'defer', text: lines(t.defer), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'entry', side: 'top' },
            target: { id: 'hit-targets', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'entry', target: 'bind-group' },
          { source: 'rel', target: 'resolve' },
          { source: 'resolve', target: 'index' },
          {
            source: { id: 'defer', side: 'top' },
            target: { id: 'bind-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'hit-targets', side: 'right' },
            target: { id: 'output', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'bind-group', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PathBindTargets;
