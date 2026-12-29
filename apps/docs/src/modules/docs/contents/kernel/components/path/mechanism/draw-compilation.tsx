import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { drawCompilationI18n } from './draw-compilation.i18n';

/** 绘制编译链流程图的语言 */
export type DrawCompilationProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Draw/way 与 Step 归一为 Source IR、解析几何并输出 Scene 图元的编译主链 */
const DrawCompilation: FC<DrawCompilationProps> = props => {
  const { lang = 'zh' } = props;
  const t = drawCompilationI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="draw-compilation" kind="linear" direction="right" align="center">
        <FlowNodes
          items={[
            { id: 'input', text: lines(t.input) },
            { id: 'normalize', text: lines(t.normalize) },
            { id: 'geometry', text: lines(t.geometry), style: logicFigureNodeStyle.important },
            { id: 'output', text: lines(t.output) },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'input', target: 'normalize' },
          { source: 'normalize', target: 'geometry' },
          { source: 'geometry', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default DrawCompilation;
