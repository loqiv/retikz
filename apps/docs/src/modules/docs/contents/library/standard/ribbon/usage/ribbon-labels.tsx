import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { defineControlledPreview, usePreviewControls } from '@/modules/docs/preview';

import { createPreviewControlContract, previewControlContract } from './ribbon-labels.controls';
import { renderRibbonLabels } from './ribbon-labels.preview';

export const previewControls = previewControlContract.controls;

const preview = defineControlledPreview(previewControlContract, values => renderRibbonLabels(values));

export const previewSource = preview.source;

/** 双语 Ribbon 标签交互示例 */
const Demo: FC<{ lang?: Lang }> = ({ lang = 'zh' }) => {
  const values = usePreviewControls(createPreviewControlContract(lang).controls);
  return renderRibbonLabels(values, lang);
};

export default Demo;
