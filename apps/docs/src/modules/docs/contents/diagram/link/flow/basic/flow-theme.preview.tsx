import type { CssColorValue } from '@retikz/core';
import { FlowNode, FlowEdge } from '@retikz/link-react/flow';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram as FlowDiagram } from '@/modules/docs/components/component-preview/theme';

import { flowThemeI18n } from './flow-theme.i18n';

/** 图形参数 */
export type FlowThemePreviewValues = {
  entityColor: CssColorValue;
  entityFillOpacity: number;
  entityStrokeWidth: number;
  relationStroke: CssColorValue;
  relationStrokeWidth: number;
  relationStrokeOpacity: number;
};

/** 用指定 controls 值渲染中文 Flow 全局配置 */
export const FlowThemePreview = (values: FlowThemePreviewValues, lang: Lang) => {
  const i18n = flowThemeI18n[lang];
  return (
    <FlowDiagram
      viewBox={
        lang === 'zh' ? { x: -71, y: -82.5, width: 420, height: 240 } : { x: -11.25, y: -64, width: 420, height: 240 }
      }
      defaultFlow={{
        node: {
          style: {
            color: values.entityColor,
            strokeWidth: values.entityStrokeWidth,
            opacity: { fill: values.entityFillOpacity },
          },
        },
        edge: {
          style: {
            stroke: values.relationStroke,
            strokeWidth: values.relationStrokeWidth,
            opacity: { stroke: values.relationStrokeOpacity },
          },
        },
      }}
    >
      <FlowNode id="draft" text={i18n.draft} />
      <FlowNode id="review" text={i18n.review} />
      <FlowNode id="publish" text={i18n.publish} shape="ellipse" />
      <FlowEdge source="draft" target="review" />
      <FlowEdge source="review" target="publish" />
    </FlowDiagram>
  );
};
