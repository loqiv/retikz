import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { usePreviewControls } from '@/modules/docs/preview';

import { createPreviewControlContract, previewControlContract } from './source-binding.controls';
import { SourceBindingPreview } from './source-binding.preview';

export { createPreviewControlContract } from './source-binding.controls';

/** 注册回退使用同一份控件定义 */
export const previewControls = previewControlContract.controls;
/** 展示 Data API 归一化结果，不派生绘图 IR */
export const previewSource = { deriveIR: false } as const;

/** 字段映射演示的语言输入 */
export type SourceBindingProps = { lang?: Lang };

const Demo: FC<SourceBindingProps> = props => {
  const { lang = 'zh' } = props;
  const values = usePreviewControls(createPreviewControlContract(lang).controls);
  return <SourceBindingPreview {...values} lang={lang} />;
};

export default Demo;
