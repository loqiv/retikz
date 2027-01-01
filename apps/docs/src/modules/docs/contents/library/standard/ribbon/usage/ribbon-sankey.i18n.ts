import type { Lang } from '@/i18n';

export const ribbonSankeyI18n = {
  zh: {
    cohortA: '队列 A',
    cohortB: '队列 B',
    cohortC: '队列 C',
    signal: '信号映射',
    context: '上下文',
    response: '响应',
    stable: '稳定',
    shifted: '偏移',
  },
  en: {
    cohortA: 'Cohort A',
    cohortB: 'Cohort B',
    cohortC: 'Cohort C',
    signal: 'Signal',
    context: 'Context',
    response: 'Response',
    stable: 'Stable',
    shifted: 'Shifted',
  },
} as const satisfies Record<Lang, Record<string, string>>;
