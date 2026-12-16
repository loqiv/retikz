import type { Lang } from '@/i18n';
import { LogicFigureEntityKind } from '@/modules/docs/components/logic-figure';

import type { TransformMechanismStage } from '../TransformMechanismFlow';

/** 计算契约完整生命周期流程标签 */
export const computationExecutionI18n: Record<Lang, ReadonlyArray<TransformMechanismStage>> = {
  zh: [
    { title: '解析声明', detail: 'resolveDataTransforms' },
    { title: '匹配全部阶段实现', detail: 'prepare', kind: LogicFigureEntityKind.Important },
    { title: '绑定实际输入', detail: 'bind' },
    { title: '依次计算与校验', detail: 'execute' },
  ],
  en: [
    { title: 'Resolve declarations', detail: 'resolveDataTransforms' },
    { title: 'Match all stage impls', detail: 'prepare', kind: LogicFigureEntityKind.Important },
    { title: 'Attach actual input', detail: 'bind' },
    { title: 'Compute & validate', detail: 'execute' },
  ],
};
