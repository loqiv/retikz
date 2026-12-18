import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { ExtensionFormatPreview } from './extension-format.preview';

/** 自定义格式包含运行时解析函数，不派生绘图 IR */
export const previewSource = { deriveIR: false } as const;

/** 自定义格式演示的语言输入 */
export type ExtensionFormatProps = { lang?: Lang };

const Demo: FC<ExtensionFormatProps> = props => {
  const { lang = 'zh' } = props;
  return <ExtensionFormatPreview lang={lang} />;
};

export default Demo;
