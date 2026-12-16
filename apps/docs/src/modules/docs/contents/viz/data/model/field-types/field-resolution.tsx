import { FlowEntities, FlowGroup, FlowLayout, FlowRelations } from '@retikz/diagram-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { LogicFigureEntityKind, logicFigureGraphProps } from '@/modules/docs/components/logic-figure';

import { fieldResolutionI18n } from './field-resolution.i18n';

/** 字段声明解析流程图的语言参数 */
export type FieldResolutionProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 展示字段属性组合如何决定类型、解析规则与类别顺序校验 */
const FieldResolution: FC<FieldResolutionProps> = props => {
  const { lang = 'zh' } = props;
  const t = fieldResolutionI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureGraphProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="field-resolution" kind="linear" direction="right" align="center" gap={20}>
        <FlowEntities items={[{ id: 'input', role: 'activity', text: lines(t.input) }]} />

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
            <FlowEntities
              items={[
                { id: 'format', role: 'activity', text: lines(t.format) },
                { id: 'declared', role: 'activity', text: lines(t.declared) },
                { id: 'infer', role: 'activity', text: lines(t.infer) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowEntities
          items={[
            { id: 'parse', role: 'activity', kind: LogicFigureEntityKind.Important, text: lines(t.parse) },
            { id: 'order', role: 'activity', text: lines(t.order) },
            { id: 'output', role: 'activity', text: lines(t.output) },
          ]}
        />
      </FlowLayout>

      <FlowRelations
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
