import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { usePreviewControls } from '@/modules/docs/preview';

import { createPreviewControlContract, previewControlContract } from './validation-policy.controls';
import { ValidationPolicyPreview } from './validation-policy.preview';

export { createPreviewControlContract } from './validation-policy.controls';

/** 注册回退使用同一份控件定义 */
export const previewControls = previewControlContract.controls;
/** 展示 Data API 校验结果，不派生绘图 IR */
export const previewSource = { deriveIR: false } as const;

/** 校验策略演示的语言输入 */
export type ValidationPolicyProps = { lang?: Lang };

const Demo: FC<ValidationPolicyProps> = props => {
  const { lang = 'zh' } = props;
  const values = usePreviewControls(createPreviewControlContract(lang).controls);
  return <ValidationPolicyPreview {...values} lang={lang} />;
};

export default Demo;
