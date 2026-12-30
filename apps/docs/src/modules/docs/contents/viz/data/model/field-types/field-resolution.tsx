import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureNodeStyle, logicFigureFlowProps } from '@/modules/docs/components/logic-figure';

import { fieldResolutionI18n } from './field-resolution.i18n';

/** 字段声明解析流程图的语言参数 */
export type FieldResolutionProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示字段属性组合如何决定类型、解析规则与类别顺序校验 */
const FieldResolution: FC<FieldResolutionProps> = props => {
  const { lang = 'zh' } = props;
  const t = fieldResolutionI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="field-resolution" kind="linear" direction="right" align="center" gap={20}>
        <FlowNodes items={[{ id: 'input', text: lines(t.input) }]} />

        <FlowGroup
          id="rule-branches"
          caption={{
            side: 'top',
            title: { text: t.ruleGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="rule-options" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'format', text: lines(t.format) },
                { id: 'declared', text: lines(t.declared) },
                { id: 'infer', text: lines(t.infer) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowNodes
          items={[
            { id: 'parse', style: logicFigureNodeStyle.important, text: lines(t.parse) },
            { id: 'order', text: lines(t.order) },
            { id: 'output', text: lines(t.output) },
          ]}
        />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'input', target: 'rule-branches' },
          { source: 'rule-branches', target: 'parse' },
          { source: 'parse', target: 'order' },
          { source: 'order', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default FieldResolution;
