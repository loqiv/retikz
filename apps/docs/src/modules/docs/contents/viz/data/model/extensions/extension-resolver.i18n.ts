import type { Lang } from '@/i18n';

/** 运行时字段解析器示例文案 */
export const extensionResolverI18n: Record<
  Lang,
  {
    sourceCaption: string;
    resultCaption: string;
  }
> = {
  zh: {
    sourceCaption: '原始季度数据',
    resultCaption: '解析后结果',
  },
  en: {
    sourceCaption: 'Raw quarterly rows',
    resultCaption: 'Resolved rows',
  },
};
