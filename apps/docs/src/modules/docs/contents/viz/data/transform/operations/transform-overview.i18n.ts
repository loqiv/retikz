import type { Lang } from '@/i18n';
import { LogicFigureEntityKind } from '@/modules/docs/components/logic-figure';

import type { TransformMechanismStage } from '../TransformMechanismFlow';

/** 变换主链执行阶段标签 */
export const transformOverviewI18n: Record<Lang, ReadonlyArray<TransformMechanismStage>> = {
  zh: [
    { title: '解析声明', detail: '校验 kind 与参数' },
    { title: '推导字段模型', detail: '推进输入与输出结构' },
    { title: '预检计算实现', detail: '确认全链实现齐备', kind: LogicFigureEntityKind.Important },
    { title: '执行并校验结果', detail: '按序计算与值域核对' },
  ],
  en: [
    { title: 'Parse declarations', detail: 'validate kind & params' },
    { title: 'Resolve field models', detail: 'advance output schema' },
    { title: 'Preflight impls', detail: 'verify every stage exists', kind: LogicFigureEntityKind.Important },
    { title: 'Execute & validate', detail: 'run stages & check values' },
  ],
};
