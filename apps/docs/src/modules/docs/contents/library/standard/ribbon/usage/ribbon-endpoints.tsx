import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { defineControlledPreview, usePreviewControls } from '@/modules/docs/preview';

import { createPreviewControlContract, previewControlContract } from './ribbon-endpoints.controls';
import { renderRibbonEndpoints } from './ribbon-endpoints.preview';

export const previewControls = previewControlContract.controls;

const preview = defineControlledPreview(previewControlContract, values => renderRibbonEndpoints(values));

export const previewSource = preview.source;

/** 双语 Ribbon 位置与端点交互示例 */
const Demo: FC<{ lang?: Lang }> = ({ lang = 'zh' }) => {
  const values = usePreviewControls(createPreviewControlContract(lang).controls);
  return renderRibbonEndpoints(values, lang);
};

export default Demo;
