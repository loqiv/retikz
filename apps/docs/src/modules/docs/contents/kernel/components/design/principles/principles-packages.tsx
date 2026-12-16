import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { principlesPackagesI18n } from './principles-packages.i18n';

export type PrinciplesPackagesProps = { lang?: Lang };

const Demo: FC<PrinciplesPackagesProps> = props => {
  const text = principlesPackagesI18n[props.lang ?? 'zh'];
  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="packages" kind="linear" direction="right" align="center" gap={32}>
        <FlowLayout
          id="inputs"
          excludeFromBounds={['react', 'external']}
          kind="linear"
          direction="down"
          align="center"
          gap={12}
          itemWidth="match-largest"
        >
          <FlowNodes
            items={[
              { id: 'react', text: 'React JSX', style: logicFigureNodeStyle.important },
              { id: 'vanilla', text: 'Vanilla Input', style: logicFigureNodeStyle.important },
              { id: 'external', text: text.external, style: logicFigureNodeStyle.importantData },
            ]}
          />
        </FlowLayout>
        <FlowLayout
          id="core-with-dependencies"
          excludeFromBounds={['optional-capabilities']}
          kind="linear"
          direction="down"
          align="center"
        >
          <FlowGroup
            id="core-group"
            layout={{ direction: 'right', rankGap: 32 }}
            caption={{ title: { text: '@retikz/core', textColor: 'gray', font: { size: 12, weight: 'normal' } } }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 12, right: 12, bottom: 30, left: 12 }}
            cornerRadius={4}
          >
            <FlowNodes
              items={[
                { id: 'ir', text: 'IR', style: logicFigureNodeStyle.importantData },
                { id: 'compile', text: 'SceneReconciler' },
                { id: 'scene', text: 'Scene', style: logicFigureNodeStyle.importantData },
              ]}
            />
          </FlowGroup>
          <FlowLayout id="optional-capabilities" kind="linear" direction="right" align="center">
            <FlowNodes items={[{ id: 'tex', text: text.tex, style: logicFigureNodeStyle.secondary }]} />
          </FlowLayout>
        </FlowLayout>
        <FlowNodes items={[{ id: 'render', text: 'render', style: logicFigureNodeStyle.important }]} />
        <FlowLayout gap={12} id="outputs" kind="linear" direction="down" align="center" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'svg', text: 'SVG' },
              { id: 'canvas', text: 'Canvas' },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'react', target: 'ir' },
          { source: 'vanilla', target: 'ir' },
          { source: 'external', target: 'ir' },
          { source: 'ir', target: 'compile' },
          { source: 'compile', target: 'scene' },
          { source: 'scene', target: 'render' },
          { source: 'render', target: 'svg' },
          { source: 'render', target: 'canvas' },
          { source: 'tex', target: 'compile', style: { ...logicFigureEdgeStyle.dependency, dashPattern: [4, 3] } },
        ]}
      />
    </PreviewFlowDiagram>
  );
};
export default Demo;
