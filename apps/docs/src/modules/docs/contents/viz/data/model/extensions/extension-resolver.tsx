import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { ExtensionResolverPreview } from './extension-resolver.preview';

/** 运行时字段解析包含函数回调，不派生绘图 IR */
export const previewSource = { deriveIR: false } as const;

/** 运行时字段解析演示的语言输入 */
export type ExtensionResolverProps = { lang?: Lang };

const Demo: FC<ExtensionResolverProps> = props => {
  const { lang = 'zh' } = props;
  return <ExtensionResolverPreview lang={lang} />;
};

export default Demo;
