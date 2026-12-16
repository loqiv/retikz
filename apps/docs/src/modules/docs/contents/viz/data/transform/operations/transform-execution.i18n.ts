import type { Lang } from '@/i18n';
import { LogicFigureEntityKind } from '@/modules/docs/components/logic-figure';

import type { TransformMechanismStage } from '../TransformMechanismFlow';

/** 同步变换入口的源码调用阶段 */
export const transformExecutionI18n: Record<Lang, ReadonlyArray<TransformMechanismStage>> = {
  zh: [
    { title: '解析变换声明', detail: 'parseDataTransformDeclarations' },
    { title: '推导阶段模型', detail: 'resolveParsedDataTransforms' },
    { title: '实现预检', detail: 'applyToView · preflight', kind: LogicFigureEntityKind.Important },
    { title: '按序执行阶段', detail: 'applyToView · apply' },
    { title: '接入并校验结果', detail: 'ingestDataTransformResult' },
  ],
  en: [
    { title: 'Parse declarations', detail: 'parseDataTransformDeclarations' },
    { title: 'Resolve stage models', detail: 'resolveParsedDataTransforms' },
    { title: 'Preflight impls', detail: 'applyToView · preflight', kind: LogicFigureEntityKind.Important },
    { title: 'Apply in order', detail: 'applyToView · apply' },
    { title: 'Ingest & validate', detail: 'ingestDataTransformResult' },
  ],
};
