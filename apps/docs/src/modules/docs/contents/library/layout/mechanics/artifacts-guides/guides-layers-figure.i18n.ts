import type { Lang } from '@/i18n';

/** 调试辅助框图层示意图的双语文案 */
export const guidesLayersFigureI18n = {
  zh: {
    itemA: '条目 A',
    itemB: '条目 B',
    itemC: '条目 C',
  },
  en: {
    itemA: 'Item A',
    itemB: 'Item B',
    itemC: 'Item C',
  },
} as const satisfies Record<Lang, Record<string, string>>;
