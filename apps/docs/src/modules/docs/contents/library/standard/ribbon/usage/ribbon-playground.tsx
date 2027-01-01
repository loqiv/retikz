import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { defineControlledPreview, usePreviewControls } from '@/modules/docs/preview';

import { createPreviewControlContract, previewControlContract } from './ribbon-playground.controls';
import { renderRibbonPlayground } from './ribbon-playground.preview';

export const previewControls = previewControlContract.controls;

const preview = defineControlledPreview(previewControlContract, values => renderRibbonPlayground(values));

export const previewSource = preview.source;

/** 双语 Ribbon 交互式 playground */
const Demo: FC<{ lang?: Lang }> = ({ lang = 'zh' }) => {
  const values = usePreviewControls(createPreviewControlContract(lang).controls);
  return renderRibbonPlayground(values, lang);
};

export default Demo;
