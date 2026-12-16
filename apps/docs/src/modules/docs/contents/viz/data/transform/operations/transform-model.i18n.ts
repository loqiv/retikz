import type { Lang } from '@/i18n';
import { LogicFigureEntityKind } from '@/modules/docs/components/logic-figure';

import type { TransformMechanismStage } from '../TransformMechanismFlow';

/** 同一例子在字段模型推进阶段的状态变化 */
export const transformModelI18n: Record<Lang, ReadonlyArray<TransformMechanismStage>> = {
  zh: [
    { title: '输入模型', detail: 'team · item · value' },
    { title: '汇总后的模型', detail: 'team · total · count', kind: LogicFigureEntityKind.Important },
    { title: '排序后的模型', detail: 'team · total · count' },
  ],
  en: [
    { title: 'Input model', detail: 'team · item · value' },
    { title: 'After summary', detail: 'team · total · count', kind: LogicFigureEntityKind.Important },
    { title: 'After sorting', detail: 'team · total · count' },
  ],
};
