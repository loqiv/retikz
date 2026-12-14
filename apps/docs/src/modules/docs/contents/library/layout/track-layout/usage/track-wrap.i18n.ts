import type { Lang } from '@/i18n';

/** TrackLayout 折列与 trackScope 对比示例文案 */
export const trackWrapI18n: Record<
  Lang,
  {
    uniformTitle: string;
    perLineTitle: string;
    shortA: string;
    shortB: string;
    longC: string;
    shortD: string;
    val: string;
  }
> = {
  zh: {
    uniformTitle: 'uniform：全局对齐首槽',
    perLineTitle: 'per-line：各列独立对齐首槽',
    shortA: '温度',
    shortB: '湿度',
    longC: '大气压强监测值',
    shortD: '风速',
    val: '正常',
  },
  en: {
    uniformTitle: 'uniform: global slot 0 width',
    perLineTitle: 'per-line: per-column slot 0 width',
    shortA: 'Temp',
    shortB: 'Hum',
    longC: 'Barometric pressure',
    shortD: 'Wind',
    val: 'OK',
  },
};
