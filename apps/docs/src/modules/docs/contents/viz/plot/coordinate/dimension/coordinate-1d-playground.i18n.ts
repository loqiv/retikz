import type { Lang } from '@/i18n';

/** 示例与控件文案 */
export const coordinate1DPlaygroundI18n = {
  zh: {
    title: '直线投影',
    data: '数据',
    events: '事件时刻',
    projection: '坐标投影',
    direction: '直线方向',
    horizontal: '横向 (horizontal)',
    vertical: '纵向 (vertical)',
    slanted: '斜向 (-30°)',
  },
  en: {
    title: 'Linear projection',
    data: 'Data',
    events: 'Event times',
    projection: 'Projection',
    direction: 'Direction',
    horizontal: 'Horizontal',
    vertical: 'Vertical',
    slanted: 'Slanted (-30°)',
  },
} satisfies Record<Lang, Record<string, string>>;
