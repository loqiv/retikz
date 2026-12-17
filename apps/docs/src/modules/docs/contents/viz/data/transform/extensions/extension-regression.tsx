import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { usePreviewControls } from '@/modules/docs/preview';

import { createPreviewControlContract, previewControlContract } from './extension-regression.controls';
import { ExtensionRegressionPreview } from './extension-regression.preview';

export { createPreviewControlContract } from './extension-regression.controls';

/** 注册回退共用控件 */
export const previewControls = previewControlContract.controls;
/** 自定义拟合器包含运行时实现，不派生绘图 IR */
export const previewSource = { deriveIR: false } as const;

/** 图示语言 */
export type ExtensionRegressionProps = { lang?: Lang };

const Demo: FC<ExtensionRegressionProps> = props => {
  const { lang = 'zh' } = props;
  const values = usePreviewControls(createPreviewControlContract(lang).controls);
  return <ExtensionRegressionPreview {...values} lang={lang} />;
};

export default Demo;
