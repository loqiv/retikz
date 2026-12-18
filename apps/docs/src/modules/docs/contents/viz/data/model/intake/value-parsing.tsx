import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { usePreviewControls } from '@/modules/docs/preview';

import { createPreviewControlContract, previewControlContract } from './value-parsing.controls';
import { ValueParsingPreview } from './value-parsing.preview';

export { createPreviewControlContract } from './value-parsing.controls';

/** 注册回退使用同一份控件定义 */
export const previewControls = previewControlContract.controls;
/** 展示 Data API 归一化结果，不派生绘图 IR */
export const previewSource = { deriveIR: false } as const;

/** 值解析演示的语言输入 */
export type ValueParsingProps = { lang?: Lang };

const Demo: FC<ValueParsingProps> = props => {
  const { lang = 'zh' } = props;
  const values = usePreviewControls(createPreviewControlContract(lang).controls);
  return <ValueParsingPreview {...values} lang={lang} />;
};

export default Demo;
