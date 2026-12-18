import type { Lang } from '@/i18n';

/** 值解析示例与控件共用文案 */
export const valueParsingI18n: Record<
  Lang,
  {
    title: string;
    inputShape: string;
    canonical: string;
    mixed: string;
    report: string;
    sourceCaption: string;
    resultCaption: string;
  }
> = {
  zh: {
    title: '值解析',
    inputShape: '存储形态',
    canonical: '标准 ISO + number',
    mixed: '内置转换混合值',
    report: 'slashDate + percent',
    sourceCaption: '原始存储值',
    resultCaption: '规范化结果',
  },
  en: {
    title: 'Value parsing',
    inputShape: 'Input shape',
    canonical: 'ISO + number',
    mixed: 'Mixed built-in coercion',
    report: 'slashDate + percent',
    sourceCaption: 'Raw stored rows',
    resultCaption: 'Normalized rows',
  },
};
