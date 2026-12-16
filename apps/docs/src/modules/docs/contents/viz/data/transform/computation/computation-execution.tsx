import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { TransformMechanismFlow } from '../TransformMechanismFlow';
import { computationExecutionI18n } from './computation-execution.i18n';

/** 流程图语言参数 */
export type ComputationExecutionProps = Readonly<{ lang?: Lang }>;

/** 展示计算契约的完整生命周期调用链 */
const ComputationExecution: FC<ComputationExecutionProps> = props => {
  const { lang = 'zh' } = props;
  return <TransformMechanismFlow stages={computationExecutionI18n[lang]} />;
};

export default ComputationExecution;
