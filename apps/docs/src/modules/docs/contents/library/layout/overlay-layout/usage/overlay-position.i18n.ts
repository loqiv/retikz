import type { Lang } from '@/i18n';

/** 功能面板的双语文案 */
export const overlayPositionI18n = {
  zh: {
    title: '局部点与自身支点',
    x: '目标横坐标',
    y: '目标纵坐标',
    self: '自身支点',
    self0: '左上角',
    self1: '中心',
    self2: '右上角',
    width: '定位槽位宽度',
  },
  en: {
    title: 'Local targets and self reference',
    x: 'Target x',
    y: 'Target y',
    self: 'Self reference',
    self0: 'Top left',
    self1: 'Center',
    self2: 'Top right',
    width: 'Positioned slot width',
  },
} satisfies Record<Lang, Record<string, string>>;
