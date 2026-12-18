import type { Lang } from '@/i18n';

/** 自定义字段格式示例文案 */
export const extensionFormatI18n: Record<
  Lang,
  {
    sourceCaption: string;
    resultCaption: string;
  }
> = {
  zh: {
    sourceCaption: '原始 K 后缀数据',
    resultCaption: '解析后结果',
  },
  en: {
    sourceCaption: 'Raw K-suffix rows',
    resultCaption: 'Parsed rows',
  },
};
