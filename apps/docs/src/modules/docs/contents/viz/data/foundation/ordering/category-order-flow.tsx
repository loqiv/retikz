import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { categoryOrderFlowI18n } from './category-order-flow.i18n';

/** 分类域排序分流图的语言参数 */
export type CategoryOrderFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 resolveCategoryDomain 经显式数组、出现序短路与预计算比较器排序的三条分支 */
const CategoryOrderFlow: FC<CategoryOrderFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = categoryOrderFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="category-order-flow" kind="linear" direction="right" align="center">
        <FlowNodes items={[{ id: 'infer', style: logicFigureNodeStyle.importantData, text: lines(t.infer) }]} />

        <FlowLayout id="branches" kind="linear" direction="down" gap={18} align="start">
          <FlowNodes
            items={[
              { id: 'explicit', text: lines(t.explicit) },
              { id: 'shortcut', style: logicFigureNodeStyle.secondary, text: lines(t.shortcut) },
            ]}
          />

          <FlowLayout id="named-branch" kind="linear" direction="right" gap={40} align="center">
            <FlowLayout
              id="col-prepare"
              kind="linear"
              direction="down"
              gap={24}
              align="center"
              excludeFromBounds={['reg']}
            >
              <FlowNodes
                items={[
                  { id: 'prepare', style: logicFigureNodeStyle.important, text: lines(t.prepare) },
                  { id: 'reg', style: logicFigureNodeStyle.secondary, text: lines(t.reg) },
                ]}
              />
            </FlowLayout>

            <FlowNodes items={[{ id: 'sort', text: lines(t.sort) }]} />
          </FlowLayout>
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'infer', side: 'right', overlap: 'separate' },
            target: { id: 'explicit', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'infer', side: 'right', overlap: 'separate' },
            target: { id: 'shortcut', side: 'left' },
            style: logicFigureEdgeStyle.secondary,
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'infer', side: 'right', overlap: 'separate' },
            target: { id: 'prepare', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'prepare', side: 'right' },
            target: { id: 'sort', side: 'left' },
          },
          {
            source: { id: 'reg', side: 'top' },
            target: { id: 'prepare', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CategoryOrderFlow;
