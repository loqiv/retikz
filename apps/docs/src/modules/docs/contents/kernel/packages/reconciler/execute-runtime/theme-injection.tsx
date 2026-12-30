import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { themeInjectionI18n } from './theme-injection.i18n';

/** Theme 注入机制流程图的显示语言 */
export type ThemeInjectionProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 CanonicalTheme 从根入口解析、进入执行帧并在 Scope 局部派生后被叶子消费的链路 */
const ThemeInjection: FC<ThemeInjectionProps> = props => {
  const { lang = 'zh' } = props;
  const t = themeInjectionI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="theme-injection" kind="linear" direction="right" gap={20} align="center">
        <FlowLayout
          id="root-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['root-inputs']}
        >
          <FlowNodes items={[{ id: 'root-resolve', text: lines(t.rootResolve) }]} />
          <FlowNodes
            items={[{ id: 'root-inputs', text: lines(t.rootInputs), style: logicFigureNodeStyle.secondary }]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'exec-ctx', text: lines(t.execCtx), style: logicFigureNodeStyle.important }]} />

        <FlowLayout
          id="scope-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['scope-inputs']}
        >
          <FlowGroup
            id="scope-group"
            caption={{
              side: 'top',
              title: { text: t.scopeGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="scope-branches" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'scope-reuse', text: lines(t.scopeReuse), style: logicFigureNodeStyle.secondary },
                  { id: 'scope-derive', text: lines(t.scopeDerive), style: logicFigureNodeStyle.important },
                ]}
              />
            </FlowLayout>
          </FlowGroup>

          <FlowNodes
            items={[{ id: 'scope-inputs', text: lines(t.scopeInputs), style: logicFigureNodeStyle.secondary }]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'consume', text: lines(t.consume) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'root-resolve', target: 'exec-ctx' },
          { source: 'exec-ctx', target: 'scope-group' },
          { source: 'scope-group', target: 'consume' },
          { source: 'root-inputs', target: 'root-resolve', style: logicFigureEdgeStyle.secondary },
          { source: 'scope-inputs', target: 'scope-group', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ThemeInjection;
