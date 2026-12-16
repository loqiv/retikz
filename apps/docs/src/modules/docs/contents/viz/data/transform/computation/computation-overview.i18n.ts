import type { Lang } from '@/i18n';
import { LogicFigureEntityKind } from '@/modules/docs/components/logic-figure';

import type { TransformMechanismStage } from '../TransformMechanismFlow';

/** 计算契约流程标签 */
export const computationOverviewI18n: Record<Lang, ReadonlyArray<TransformMechanismStage>> = {
  zh: [
    { title: '变换计划', detail: '声明与字段模型' },
    { title: '准备整条链', detail: '全链预检与路由', kind: LogicFigureEntityKind.Important },
    { title: '绑定输入', detail: '关联数据与选项' },
    { title: '计算并校验', detail: '按序执行并核对模型' },
  ],
  en: [
    { title: 'Transform plan', detail: 'declarations & model' },
    { title: 'Prepare chain', detail: 'preflight & stage routing', kind: LogicFigureEntityKind.Important },
    { title: 'Bind input', detail: 'attach data & options' },
    { title: 'Execute & validate', detail: 'run stages & verify output' },
  ],
};
