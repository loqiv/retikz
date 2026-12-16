import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { TransformMechanismFlow } from '../TransformMechanismFlow';
import { computationOverviewI18n } from './computation-overview.i18n';

/** 流程图语言参数 */
export type ComputationOverviewProps = Readonly<{ lang?: Lang }>;

/** 展示计算契约的准备、绑定与执行流程 */
const ComputationOverview: FC<ComputationOverviewProps> = props => {
  const { lang = 'zh' } = props;
  return <TransformMechanismFlow stages={computationOverviewI18n[lang]} />;
};

export default ComputationOverview;
