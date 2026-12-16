import { FlowNode, FlowEdge } from '@retikz/link-react/flow';
import type { FC, ReactElement } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram as FlowDiagram } from '@/modules/docs/components/component-preview/theme';
import type { PreviewControlValuesFor } from '@/modules/docs/preview';
import { defineControlledPreview } from '@/modules/docs/preview';

import { flowThemeControls, createPreviewControlContract } from './flow-theme.controls';
import { flowThemeI18n } from './flow-theme.i18n';

/** 注册 controls 自动发现的回退导出 */
export const previewControls = flowThemeControls;

/** 用指定 controls 值渲染中文 Flow 全局配置 */
export const renderFlowThemePreview = (
  values: PreviewControlValuesFor<typeof flowThemeControls>,
  lang: Lang,
): ReactElement => (
  <FlowDiagram
    viewBox={{ x: -71, y: -82.5, width: 420, height: 240 }}
    defaultFlow={{
      node: {
        style: {
          color: values.nodeColor,
          strokeWidth: values.nodeStrokeWidth,
          opacity: { fill: values.nodeFillOpacity },
        },
      },
      edge: {
        style: {
          stroke: values.edgeStroke,
          strokeWidth: values.edgeStrokeWidth,
          opacity: { stroke: values.edgeStrokeOpacity },
        },
      },
    }}
  >
    <FlowNode id="draft" text={flowThemeI18n[lang].draft} />
    <FlowNode id="review" text={flowThemeI18n[lang].review} />
    <FlowNode id="publish" text={flowThemeI18n[lang].publish} shape="ellipse" />
    <FlowEdge source="draft" target="review" />
    <FlowEdge source="review" target="publish" />
  </FlowDiagram>
);

const createPreview = (lang: Lang) =>
  defineControlledPreview(createPreviewControlContract(lang), values => renderFlowThemePreview(values, lang));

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
