import type { Lang } from '@/i18n';

export const ribbonChordI18n = {
  zh: {
    east: '华东',
    south: '华南',
    north: '华北',
    west: '西南',
  },
  en: {
    east: 'East',
    south: 'South',
    north: 'North',
    west: 'West',
  },
} as const satisfies Record<Lang, Record<string, string>>;
