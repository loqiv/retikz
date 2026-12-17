import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { usePreviewControls } from '@/modules/docs/preview';

import { createPreviewControlContract, previewControlContract } from './data-model-order.controls';
import { DataModelOrderPreview } from './data-model-order.preview';

export { createPreviewControlContract } from './data-model-order.controls';

/** 注册回退使用同一份控件定义 */
export const previewControls = previewControlContract.controls;
/** 展示分类域解析结果，不派生绘图 IR */
export const previewSource = { deriveIR: false } as const;

/** 分类顺序演示的语言输入 */
export type DataModelOrderProps = { lang?: Lang };

const Demo: FC<DataModelOrderProps> = props => {
  const { lang = 'zh' } = props;
  const values = usePreviewControls(createPreviewControlContract(lang).controls);
  return <DataModelOrderPreview {...values} lang={lang} />;
};

export default Demo;
