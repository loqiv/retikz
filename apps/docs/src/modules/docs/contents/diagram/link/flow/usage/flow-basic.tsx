import type { WebFontSizePreset, IRLine, IRTextBlock } from '@retikz/core';
import { FlowNodes, FlowEdges } from '@retikz/link-react/flow';
import type { FlowEdgeDirection } from '@retikz/link/flow';
import type { FC, ReactElement } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram as FlowDiagram } from '@/modules/docs/components/component-preview/theme';
import type { PreviewControlValuesFor } from '@/modules/docs/preview';
import { defineControlledPreview } from '@/modules/docs/preview';

import { flowBasicControls, createPreviewControlContract } from './flow-basic.controls';
import { flowBasicI18n } from './flow-basic.i18n';

/** 注册 controls 自动发现的回退导出 */
export const previewControls = flowBasicControls;

const subtitleFontSizes = ['xs', 'sm', 'base', 'lg'] as const;

const textAlignValues = ['start', 'middle', 'end'] as const;

const edgeDirectionValues: ReadonlyArray<FlowEdgeDirection> = ['forward', 'reverse', 'both', 'none'];

const flowColorOptions = ['#cf3f3f', '#3b9b63', '#d97706', 'dodgerblue'] as const;

const isFlowColor = (value: string): value is (typeof flowColorOptions)[number] =>
  flowColorOptions.some(color => color === value);

const isSubtitleFontSize = (value: string): value is WebFontSizePreset =>
  subtitleFontSizes.some(size => size === value);

const isTextAlign = (value: string): value is (typeof textAlignValues)[number] =>
  textAlignValues.some(align => align === value);

const isEdgeDirection = (value: string): value is FlowEdgeDirection =>
  edgeDirectionValues.some(direction => direction === value);

/** 将面板文本组装为有效的多行 Flow Node TextBlock */
const formTextOf = (values: PreviewControlValuesFor<typeof flowBasicControls>, lang: Lang): IRTextBlock => {
  const mainLines = values.formText.split('\n');
  const hasMainText = mainLines.some(line => line.trim().length > 0);
  const subtitle = values.formSubtitle.trim();
  const text: Array<IRLine> = hasMainText ? mainLines : subtitle.length > 0 ? [] : [flowBasicI18n[lang].fallback];

  if (subtitle.length > 0) {
    if (!isSubtitleFontSize(values.formSubtitleSize)) {
      throw new Error(`Unsupported Flow subtitle font size: ${values.formSubtitleSize}`);
    }

    text.push({ text: subtitle, fill: values.formSubtitleColor, font: { size: values.formSubtitleSize } });
  }

  return text;
};

/** 用指定 controls 值渲染表单填写流程 */
export const renderFlowBasicPreview = (
  values: PreviewControlValuesFor<typeof flowBasicControls>,
  lang: Lang,
): ReactElement => {
  const direction = isEdgeDirection(values.edgeDirection) ? values.edgeDirection : 'forward';
  const edgeStyle = isFlowColor(values.edgeStroke) ? { stroke: values.edgeStroke } : undefined;
  const nodeStyle = isFlowColor(values.formColor) ? { color: values.formColor } : undefined;

  return (
    <FlowDiagram>
      <FlowNodes
        items={[
          { id: 'user-input', text: flowBasicI18n[lang].user },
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
          { id: 'backend-validation', text: flowBasicI18n[lang].backend },
          { id: 'database-input', text: flowBasicI18n[lang].database },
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

const createPreview = (lang: Lang) =>
  defineControlledPreview(createPreviewControlContract(lang), values => renderFlowBasicPreview(values, lang));

const previews = { zh: createPreview('zh'), en: createPreview('en') };

export const previewSource = previews.zh.source;

/** Flow 示例语言 */
export type FlowPreviewProps = Readonly<{ lang?: Lang }>;

/** 当前语言的 Flow 交互示例 */
const Demo: FC<FlowPreviewProps> = props => {
  const { lang = 'zh' } = props;
  const Preview = previews[lang].Component;
  return <Preview />;
};

export default Demo;
