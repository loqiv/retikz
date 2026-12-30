import type { Lang } from '@/i18n';
import type { PreviewControlContract } from '@/modules/docs/preview';
import { definePreviewControls } from '@/modules/docs/preview';

import { flowThemeI18n } from './flow-theme.i18n';

/** Flow 全局配置 demo 的稳定 control id */
export const FlowThemeControlId = {
  NodeColor: 'nodeColor',
  NodeFillOpacity: 'nodeFillOpacity',
  NodeStrokeWidth: 'nodeStrokeWidth',
  EdgeStroke: 'edgeStroke',
  EdgeStrokeWidth: 'edgeStrokeWidth',
  EdgeStrokeOpacity: 'edgeStrokeOpacity',
} as const;

type FlowThemeControlCopy = Readonly<{
  title: string;
  nodeSection: string;
  nodeColorLabel: string;
  nodeFillOpacityLabel: string;
  nodeStrokeWidthLabel: string;
  edgeSection: string;
  edgeStrokeLabel: string;
  edgeStrokeWidthLabel: string;
  edgeStrokeOpacityLabel: string;
}>;

/** 建立双语同构的 Flow 全局配置 controls 契约 */
export const defineFlowThemeControlContract = (copy: FlowThemeControlCopy) => {
  const controls = definePreviewControls({
    presentation: 'panel',
    defaultSize: 50,
    title: copy.title,
    sections: [
      {
        label: copy.nodeSection,
        controls: [
          {
            kind: 'color',
            id: FlowThemeControlId.NodeColor,
            label: copy.nodeColorLabel,
            defaultValue: '#334155',
          },
          {
            kind: 'range',
            id: FlowThemeControlId.NodeFillOpacity,
            label: copy.nodeFillOpacityLabel,
            defaultValue: 1,
            min: 0.2,
            max: 1,
            step: 0.1,
          },
          {
            kind: 'range',
            id: FlowThemeControlId.NodeStrokeWidth,
            label: copy.nodeStrokeWidthLabel,
            defaultValue: 1,
            min: 1,
            max: 4,
            step: 0.5,
          },
        ],
      },
      {
        label: copy.edgeSection,
        controls: [
          {
            kind: 'color',
            id: FlowThemeControlId.EdgeStroke,
            label: copy.edgeStrokeLabel,
            defaultValue: '#64748b',
          },
          {
            kind: 'range',
            id: FlowThemeControlId.EdgeStrokeWidth,
            label: copy.edgeStrokeWidthLabel,
            defaultValue: 1,
            min: 1,
            max: 4,
            step: 0.5,
          },
          {
            kind: 'range',
            id: FlowThemeControlId.EdgeStrokeOpacity,
            label: copy.edgeStrokeOpacityLabel,
            defaultValue: 0.9,
            min: 0.2,
            max: 1,
            step: 0.1,
          },
        ],
      },
    ],
  });

  return {
    controls,
    canonicalValues: {
      nodeColor: '#334155' as const,
      nodeFillOpacity: 1,
      nodeStrokeWidth: 1,
      edgeStroke: '#64748b' as const,
      edgeStrokeWidth: 1,
      edgeStrokeOpacity: 0.9,
    },
    relatedApis: [
      'FlowDiagram.defaultFlow.node.style.color',
      'FlowDiagram.defaultFlow.node.style.opacity.fill',
      'FlowDiagram.defaultFlow.node.style.strokeWidth',
      'FlowDiagram.defaultFlow.edge.style.stroke',
      'FlowDiagram.defaultFlow.edge.style.strokeWidth',
      'FlowDiagram.defaultFlow.edge.style.opacity.stroke',
    ],
  } satisfies PreviewControlContract;
};

/** 按当前文档语言建立面板契约 */
export const createPreviewControlContract = (lang: Lang = 'zh') =>
  defineFlowThemeControlContract(flowThemeI18n[lang].controls);

export const previewControlContract = createPreviewControlContract();

export const flowThemeControls = previewControlContract.controls;
