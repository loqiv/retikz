import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { usePreviewControls } from '@/modules/docs/preview';

import { createPreviewControlContract, previewControlContract } from './extension-statistics.controls';
import { ExtensionStatisticsPreview } from './extension-statistics.preview';

export { createPreviewControlContract } from './extension-statistics.controls';

/** 注册回退使用同一份控件定义 */
export const previewControls = previewControlContract.controls;
/** 自定义算子包含运行时实现，不派生绘图 IR */
export const previewSource = { deriveIR: false } as const;

/** 自定义算子演示的语言输入 */
export type ExtensionStatisticsProps = { lang?: Lang };

const Demo: FC<ExtensionStatisticsProps> = props => {
  const { lang = 'zh' } = props;
  const values = usePreviewControls(createPreviewControlContract(lang).controls);
  return <ExtensionStatisticsPreview {...values} lang={lang} />;
};

export default Demo;
