import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { TransformMechanismFlow } from '../TransformMechanismFlow';
import { transformOverviewI18n } from './transform-overview.i18n';

/** 流程图语言参数 */
export type TransformOverviewProps = Readonly<{ lang?: Lang }>;

/** 展示同步变换入口的主链阶段 */
const TransformOverview: FC<TransformOverviewProps> = props => {
  const { lang = 'zh' } = props;
  return <TransformMechanismFlow stages={transformOverviewI18n[lang]} />;
};

export default TransformOverview;
