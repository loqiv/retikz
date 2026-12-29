import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { scaleResolveFlowI18n } from './scale-resolve-flow.i18n';

/** 比例尺解析与异常保护主链图的语言参数 */
export type ScaleResolveFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 resolveScale 从注册表解析、三家族构建到 protectScaleResolution 包装的完整流程 */
const ScaleResolveFlow: FC<ScaleResolveFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = scaleResolveFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scale-resolve-flow" kind="linear" direction="down" gap={24} align="center">
        <FlowLayout id="row-in" kind="linear" direction="right" gap={22} align="center">
          <FlowNodes
            items={[
              { id: 'op', text: lines(t.op) },
              { id: 'reg', style: logicFigureNodeStyle.secondary, text: lines(t.reg) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'entry', style: logicFigureNodeStyle.important, text: lines(t.entry) }]} />

        <FlowLayout id="row-families" kind="linear" direction="right" gap={16} align="center">
          <FlowNodes
            items={[
              { id: 'cont', text: lines(t.cont) },
              { id: 'disc', text: lines(t.disc) },
              { id: 'grad', text: lines(t.grad) },
            ]}
          />
        </FlowLayout>

        <FlowLayout id="tail-guard" kind="linear" direction="down" gap={20} align="center" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'guard', style: logicFigureNodeStyle.important, text: lines(t.guard) },
              { id: 'res', style: logicFigureNodeStyle.importantData, text: lines(t.res) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'op', side: 'bottom' },
            target: { id: 'entry', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'reg', side: 'bottom' },
            target: { id: 'entry', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'entry', side: 'bottom', overlap: 'separate' },
            target: { id: 'cont', side: 'top' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'entry', side: 'bottom', overlap: 'separate' },
            target: { id: 'disc', side: 'top' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'entry', side: 'bottom', overlap: 'separate' },
            target: { id: 'grad', side: 'top' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'cont', side: 'bottom' },
            target: { id: 'guard', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'disc', side: 'bottom' },
            target: { id: 'guard', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'grad', side: 'bottom' },
            target: { id: 'guard', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          { source: { id: 'guard', side: 'bottom' }, target: { id: 'res', side: 'top' } },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScaleResolveFlow;
