import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { crossPackageDesignI18n } from './cross-package-design.i18n';

export type CrossPackageDesignFigureProps = Readonly<{ lang?: Lang }>;

export const CrossPackageDesignFigure: FC<CrossPackageDesignFigureProps> = props => {
  const { lang = 'zh' } = props;
  const i18n = crossPackageDesignI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} layout={{ direction: 'right', nodeGap: 16 }}>
      <FlowLayout kind="linear" id="cross-package-design" direction="right" align="center" gap={32}>
        <FlowNodes
          items={[
            { id: 'problem', text: i18n.problem },
            { id: 'owner', text: i18n.owner, style: logicFigureNodeStyle.important },
            { id: 'contract', text: i18n.contract, style: logicFigureNodeStyle.important },
            { id: 'extension', text: i18n.extension, style: logicFigureNodeStyle.important },
            { id: 'loop', text: i18n.loop },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'problem', target: 'owner', label: i18n.assign },
          { source: 'owner', target: 'contract', label: i18n.define },
          { source: 'contract', target: 'extension', label: i18n.extend },
          { source: 'extension', target: 'loop', label: i18n.verify },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CrossPackageDesignFigure;
