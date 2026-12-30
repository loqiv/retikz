import type { WebFontSizePreset, IRLine, IRTextBlock, CssColorValue } from '@retikz/core';
import { FlowNodes, FlowEdges } from '@retikz/link-react/flow';
import type { FlowEdgeDirection } from '@retikz/link/flow';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram as FlowDiagram } from '@/modules/docs/components/component-preview/theme';

import { flowBasicI18n } from './flow-basic.i18n';

/** 图形参数 */
export type FlowBasicPreviewValues = {
  formShape: string;
  formColor: CssColorValue;
  formText: string;
  formSubtitle: string;
  formSubtitleSize: string;
  formSubtitleColor: CssColorValue;
  formTextAlign: string;
  formLineHeight: number;
  formMaxTextWidth: number;
  edgeDirection: string;
  edgeStroke: CssColorValue;
};

const subtitleFontSizes = ['xs', 'sm', 'base', 'lg'] as const;

const textAlignValues = ['start', 'middle', 'end'] as const;

const edgeDirectionValues: ReadonlyArray<FlowEdgeDirection> = ['forward', 'reverse', 'both', 'none'];

const isSubtitleFontSize = (value: string): value is WebFontSizePreset =>
  subtitleFontSizes.some(size => size === value);

const isTextAlign = (value: string): value is (typeof textAlignValues)[number] =>
  textAlignValues.some(align => align === value);

const isEdgeDirection = (value: string): value is FlowEdgeDirection =>
  edgeDirectionValues.some(direction => direction === value);

/** 将面板文本组装为有效的多行 Flow Node TextBlock */
const formTextOf = (values: FlowBasicPreviewValues, lang: Lang): IRTextBlock => {
  const i18n = flowBasicI18n[lang];
  const mainLines = values.formText.split('\n');
  const hasMainText = mainLines.some(line => line.trim().length > 0);
  const subtitle = values.formSubtitle.trim();
  const text: Array<IRLine> = hasMainText ? mainLines : subtitle.length > 0 ? [] : [i18n.frontendForm];

  if (subtitle.length > 0) {
    if (!isSubtitleFontSize(values.formSubtitleSize)) {
      throw new Error(`Unsupported Flow subtitle font size: ${values.formSubtitleSize}`);
    }

    text.push({ text: subtitle, fill: values.formSubtitleColor, font: { size: values.formSubtitleSize } });
  }

  return text;
};

/** 用指定 controls 值渲染表单填写流程 */
export const FlowBasicPreview = (values: FlowBasicPreviewValues, lang: Lang) => {
  const i18n = flowBasicI18n[lang];
  const direction = isEdgeDirection(values.edgeDirection) ? values.edgeDirection : 'forward';
  const edgeStyle = values.edgeStroke === 'none' ? undefined : { stroke: values.edgeStroke };
  const nodeStyle = values.formColor === 'none' ? undefined : { color: values.formColor };

  return (
    <FlowDiagram>
      <FlowNodes
        items={[
          { id: 'user-input', text: i18n.userInput },
          {
            id: 'frontend-form',
            text: formTextOf(values, lang),
            shape: values.formShape,
            ...(nodeStyle === undefined ? {} : { style: nodeStyle }),
            layout: {
              textAlign: isTextAlign(values.formTextAlign) ? values.formTextAlign : undefined,
              lineHeight: values.formLineHeight,
              maxTextWidth: values.formMaxTextWidth,
            },
          },
          { id: 'backend-validation', text: i18n.backendService },
          { id: 'database-input', text: i18n.databaseInput },
        ]}
      />
      <FlowEdges
        items={[
          {
            source: 'user-input',
            target: 'frontend-form',
            direction,
            ...(edgeStyle === undefined ? {} : { style: edgeStyle }),
          },
          {
            source: 'frontend-form',
            target: 'backend-validation',
            direction,
            ...(edgeStyle === undefined ? {} : { style: edgeStyle }),
          },
          {
            source: 'backend-validation',
            target: 'database-input',
            direction,
            ...(edgeStyle === undefined ? {} : { style: edgeStyle }),
          },
        ]}
      />
    </FlowDiagram>
  );
};
