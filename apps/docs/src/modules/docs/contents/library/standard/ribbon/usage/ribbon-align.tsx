import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { defineControlledPreview, usePreviewControls } from '@/modules/docs/preview';

import { createPreviewControlContract, previewControlContract } from './ribbon-align.controls';
import { renderRibbonAlign } from './ribbon-align.preview';

export const previewControls = previewControlContract.controls;

const preview = defineControlledPreview(previewControlContract, values => renderRibbonAlign(values));

export const previewSource = preview.source;

/** 双语 Ribbon 路径对齐与端帽交互示例 */
const Demo: FC<{ lang?: Lang }> = ({ lang = 'zh' }) => {
  const values = usePreviewControls(createPreviewControlContract(lang).controls);
  return renderRibbonAlign(values);
};

export default Demo;
