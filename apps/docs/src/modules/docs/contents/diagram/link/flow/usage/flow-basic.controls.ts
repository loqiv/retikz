import type { Lang } from '@/i18n';
import type { PreviewControlContract } from '@/modules/docs/preview';
import { definePreviewControls } from '@/modules/docs/preview';

import { flowBasicI18n } from './flow-basic.i18n';

/** 基础 Flow demo 的稳定 control id */
export const FlowBasicControlId = {
  FormShape: 'formShape',
  FormColor: 'formColor',
  FormText: 'formText',
  FormSubtitle: 'formSubtitle',
  FormSubtitleSize: 'formSubtitleSize',
  FormSubtitleColor: 'formSubtitleColor',
  FormTextAlign: 'formTextAlign',
  FormLineHeight: 'formLineHeight',
  FormMaxTextWidth: 'formMaxTextWidth',
  EdgeDirection: 'edgeDirection',
  EdgeStroke: 'edgeStroke',
} as const;

type FlowBasicControlOption = Readonly<{
  value: string;
  label: string;
}>;

type FlowBasicControlCopy = Readonly<{
  title: string;
  formSection: string;
  formShapeLabel: string;
  formShapeOptions: ReadonlyArray<FlowBasicControlOption>;
  formColorLabel: string;
  formColorOptions: ReadonlyArray<FlowBasicControlOption>;
  formTextLabel: string;
  formTextPlaceholder: string;
  formTextDefault: string;
  formSubtitleLabel: string;
  formSubtitlePlaceholder: string;
  formSubtitleDefault: string;
  formSubtitleSizeLabel: string;
  formSubtitleSizeOptions: ReadonlyArray<FlowBasicControlOption>;
  formSubtitleColorLabel: string;
  formTextAlignLabel: string;
  formTextAlignOptions: ReadonlyArray<FlowBasicControlOption>;
  formLineHeightLabel: string;
  formMaxTextWidthLabel: string;
  edgeSection: string;
  edgeDirectionLabel: string;
  edgeDirectionOptions: ReadonlyArray<FlowBasicControlOption>;
  edgeStrokeLabel: string;
  edgeStrokeOptions: ReadonlyArray<FlowBasicControlOption>;
}>;

/** 建立双语同构的基础 Flow controls 契约 */
export const defineFlowBasicControlContract = (copy: FlowBasicControlCopy) => {
  const controls = definePreviewControls({
    presentation: 'panel',
    title: copy.title,
    sections: [
      {
        label: copy.formSection,
        controls: [
          {
            kind: 'select',
            id: FlowBasicControlId.FormShape,
            label: copy.formShapeLabel,
            defaultValue: 'rectangle',
            options: copy.formShapeOptions,
          },
          {
            kind: 'select',
            id: FlowBasicControlId.FormColor,
            label: copy.formColorLabel,
            defaultValue: 'none',
            options: copy.formColorOptions,
          },
          {
            kind: 'text',
            id: FlowBasicControlId.FormText,
            label: copy.formTextLabel,
            defaultValue: copy.formTextDefault,
            placeholder: copy.formTextPlaceholder,
            multiline: true,
          },
          {
            kind: 'text',
            id: FlowBasicControlId.FormSubtitle,
            label: copy.formSubtitleLabel,
            defaultValue: copy.formSubtitleDefault,
            placeholder: copy.formSubtitlePlaceholder,
            multiline: false,
          },
          {
            kind: 'select',
            id: FlowBasicControlId.FormSubtitleSize,
            label: copy.formSubtitleSizeLabel,
            defaultValue: 'sm',
            options: copy.formSubtitleSizeOptions,
          },
          {
            kind: 'color',
            id: FlowBasicControlId.FormSubtitleColor,
            label: copy.formSubtitleColorLabel,
            defaultValue: '#6b7280',
          },
          {
            kind: 'select',
            id: FlowBasicControlId.FormTextAlign,
            label: copy.formTextAlignLabel,
            defaultValue: 'middle',
            options: copy.formTextAlignOptions,
          },
          {
            kind: 'range',
            id: FlowBasicControlId.FormLineHeight,
            label: copy.formLineHeightLabel,
            defaultValue: 18,
            min: 14,
            max: 32,
            step: 1,
          },
          {
            kind: 'range',
            id: FlowBasicControlId.FormMaxTextWidth,
            label: copy.formMaxTextWidthLabel,
            defaultValue: 160,
            min: 30,
            max: 240,
            step: 10,
          },
        ],
      },
      {
        label: copy.edgeSection,
        controls: [
          {
            kind: 'select',
            id: FlowBasicControlId.EdgeDirection,
            label: copy.edgeDirectionLabel,
            defaultValue: 'forward',
            options: copy.edgeDirectionOptions,
          },
          {
            kind: 'select',
            id: FlowBasicControlId.EdgeStroke,
            label: copy.edgeStrokeLabel,
            defaultValue: 'none',
            options: copy.edgeStrokeOptions,
          },
        ],
      },
    ],
  });

  return {
    controls,
    canonicalValues: {
      formShape: 'rectangle' as const,
      formColor: 'none' as const,
      formText: copy.formTextDefault,
      formSubtitle: copy.formSubtitleDefault,
      formSubtitleSize: 'sm' as const,
      formSubtitleColor: '#6b7280' as const,
      formTextAlign: 'middle' as const,
      formLineHeight: 18,
      formMaxTextWidth: 160,
      edgeDirection: 'forward' as const,
      edgeStroke: 'none' as const,
    },
    relatedApis: [
      'FlowNode.shape',
      'FlowNode.style',
      'FlowNode.text',
      'FlowNode.layout',
      'FlowEdge.direction',
      'FlowEdge.style',
    ],
  } satisfies PreviewControlContract;
};

/** 按当前文档语言建立面板契约 */
export const createPreviewControlContract = (lang: Lang = 'zh') =>
  defineFlowBasicControlContract(flowBasicI18n[lang].controls);

export const previewControlContract = createPreviewControlContract();

export const flowBasicControls = previewControlContract.controls;
