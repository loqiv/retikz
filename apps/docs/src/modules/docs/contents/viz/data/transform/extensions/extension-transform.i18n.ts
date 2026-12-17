import type { Lang } from '@/i18n';

/** 自定义字段缩放示例与控件共用文案 */
export const extensionTransformI18n: Record<
  Lang,
  {
    title: string;
    factor: string;
    sourceCaption: string;
    resultCaption: string;
  }
> = {
  zh: {
    title: '自定义字段缩放',
    factor: '缩放倍数',
    sourceCaption: '原始坐标',
    resultCaption: '变换结果',
  },
  en: {
    title: 'Custom field scaling',
    factor: 'Scale factor',
    sourceCaption: 'Source coordinates',
    resultCaption: 'Transformed rows',
  },
};
