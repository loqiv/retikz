import type { FC } from 'react';

import type { Lang } from '@/i18n';

import { TransformMechanismFlow } from '../TransformMechanismFlow';
import { transformExecutionI18n } from './transform-execution.i18n';

/** 流程图语言参数 */
export type TransformExecutionProps = Readonly<{ lang?: Lang }>;

/** 展示同步变换入口 applyDataTransforms 的源码执行链 */
const TransformExecution: FC<TransformExecutionProps> = props => {
  const { lang = 'zh' } = props;
  return <TransformMechanismFlow stages={transformExecutionI18n[lang]} columns={3} />;
};

export default TransformExecution;
