import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { TransformMechanismFlow } from '../TransformMechanismFlow';
import { transformModelI18n } from './transform-model.i18n';

/** 字段模型推进示意图的语言参数 */
export type TransformModelProps = Readonly<{ lang?: Lang }>;

/** 用具体字段集合说明变换链各阶段对字段模型的推进 */
const TransformModel: FC<TransformModelProps> = props => {
  const { lang = 'zh' } = props;
  return <TransformMechanismFlow stages={transformModelI18n[lang]} />;
};

export default TransformModel;
