import type { Lang } from '@/i18n';

export const ribbonMultisegmentI18n = {
  zh: {
    eventA: '事件 A · 港口核验',
    eventB: '事件 B · 线索汇总',
    eventC: '事件 C · 终端归档',
    targetTop: '目标组 1',
    targetBottom: '目标组 2',
  },
  en: {
    eventA: 'Event A · Harbor check',
    eventB: 'Event B · Lead merge',
    eventC: 'Event C · Final archive',
    targetTop: 'Group 1',
    targetBottom: 'Group 2',
  },
} as const satisfies Record<Lang, Record<string, string>>;
