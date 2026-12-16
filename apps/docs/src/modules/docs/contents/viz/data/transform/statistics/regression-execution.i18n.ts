import type { Lang } from '@/i18n';
import { LogicFigureEntityKind } from '@/modules/docs/components/logic-figure';

import type { TransformMechanismStage } from '../TransformMechanismFlow';

/** 单组拟合与采样的源码阅读顺序 */
export const regressionExecutionI18n: Record<Lang, ReadonlyArray<TransformMechanismStage>> = {
  zh: [
    { title: '分组提取有效观测', detail: 'computeSmooth' },
    { title: '拟合回归模型', detail: 'regression.fit · implementation.fit', kind: LogicFigureEntityKind.Important },
    { title: '计算并校验采样域', detail: 'sampleExtentOf · assertExtent' },
    { title: '线性采样预测', detail: 'linearSamplesOf · model.predict' },
    { title: '生成预测行', detail: 'computeSmooth' },
  ],
  en: [
    { title: 'Group finite observations', detail: 'computeSmooth' },
    {
      title: 'Fit regression model',
      detail: 'regression.fit · implementation.fit',
      kind: LogicFigureEntityKind.Important,
    },
    { title: 'Validate sample extent', detail: 'sampleExtentOf · assertExtent' },
    { title: 'Sample & predict', detail: 'linearSamplesOf · model.predict' },
    { title: 'Emit prediction rows', detail: 'computeSmooth' },
  ],
};
