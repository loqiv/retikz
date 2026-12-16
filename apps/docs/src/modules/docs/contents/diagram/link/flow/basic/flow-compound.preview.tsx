import { FlowNode, FlowGroup, FlowLayout, FlowEdge } from '@retikz/link-react/flow';
import type { FlowDirection, FlowLayoutAlignment } from '@retikz/link/flow';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram as FlowDiagram } from '@/modules/docs/components/component-preview/theme';

import { flowCompoundI18n } from './flow-compound.i18n';

/** 图形参数 */
export type FlowCompoundPreviewValues = {
  groupDirection: string;
  groupNodeGap: number;
  groupRankGap: number;
  layoutDirection: string;
  layoutGap: number;
  layoutAlign: string;
};

const flowDirections: ReadonlyArray<FlowDirection> = ['up', 'right', 'down', 'left'];

const flowLayoutAlignments: ReadonlyArray<FlowLayoutAlignment> = ['start', 'center', 'end'];

/** 将 controls 值收窄为公开 Flow direction */
const flowDirectionOf = (value: string): FlowDirection => {
  const direction = flowDirections.find(candidate => candidate === value);
  if (direction === undefined) throw new Error(`Unsupported Flow direction: ${value}`);
  return direction;
};

/** 将 controls 值收窄为公开 Flow Layout alignment */
const flowLayoutAlignmentOf = (value: string): FlowLayoutAlignment => {
  const alignment = flowLayoutAlignments.find(candidate => candidate === value);
  if (alignment === undefined) throw new Error(`Unsupported Flow Layout alignment: ${value}`);
  return alignment;
};

/** 用指定 controls 值渲染中文 Flow 分组排布 */
export const FlowCompoundPreview = (values: FlowCompoundPreviewValues, lang: Lang) => {
  const i18n = flowCompoundI18n[lang];
  return (
    <FlowDiagram viewBox={{ x: -100, y: -86, width: 400, height: 460 }}>
      <FlowLayout kind="linear" id="sections" direction="down" gap={28} align="center">
        <FlowGroup
          id="service"
          caption={{ title: { text: i18n.serviceEntry } }}
          layout={{
            direction: flowDirectionOf(values.groupDirection),
            nodeGap: values.groupNodeGap,
            rankGap: values.groupRankGap,
          }}
        >
          <FlowNode id="request" text={i18n.request} shape="diamond" />
          <FlowNode id="validate" text={i18n.validate} />
          <FlowNode id="authorize" text={i18n.authorize} />
        </FlowGroup>
        <FlowLayout
          kind="linear"
          id="storage"
          direction={flowDirectionOf(values.layoutDirection)}
          gap={values.layoutGap}
          align={flowLayoutAlignmentOf(values.layoutAlign)}
        >
          <FlowNode id="queue" text={i18n.queue} />
          <FlowNode id="database" text={i18n.database} />
        </FlowLayout>
      </FlowLayout>
      <FlowEdge source="request" target="validate" />
      <FlowEdge source="request" target="authorize" />
      <FlowEdge source="service" target="queue" />
      <FlowEdge source="queue" target="database" />
    </FlowDiagram>
  );
};
