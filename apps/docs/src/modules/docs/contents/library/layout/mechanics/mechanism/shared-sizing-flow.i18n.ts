import type { Lang } from '@/i18n';

/** 单轴求解与有界分配流程图的双语文案 */
export const sharedSizingFlowI18n = {
  zh: {
    policy: ['容器单轴尺寸求解', 'calculateLayoutAxisSize'],
    content: ['扣除内边距得内容区', 'contentRectOf'],
    weighted: ['有界加权冻结迭代', 'distributeWeightedLayoutSizes'],
    sum: ['补偿求和与相对容差', 'compensatedLayoutSum / layoutEpsilon'],
    space: ['剩余空间分布', 'calculateSpaceDistribution'],
    edgeSum: '每轮重算余量',
    edgeResidual: '未吸收余量',
  },
  en: {
    policy: ['Single-axis container sizing', 'calculateLayoutAxisSize'],
    content: ['Inset padding to content box', 'contentRectOf'],
    weighted: ['Bounded weighted freeze loop', 'distributeWeightedLayoutSizes'],
    sum: ['Compensated sum & tolerance', 'compensatedLayoutSum / layoutEpsilon'],
    space: ['Free-space distribution', 'calculateSpaceDistribution'],
    edgeSum: 'per-round sum',
    edgeResidual: 'residual space',
  },
} as const satisfies Record<
  Lang,
  {
    policy: readonly [string, string];
    content: readonly [string, string];
    weighted: readonly [string, string];
    sum: readonly [string, string];
    space: readonly [string, string];
    edgeSum: string;
    edgeResidual: string;
  }
>;
