import type { Lang } from '@/i18n';

/** 分类顺序示例与控件共用文案 */
export const versionOrderI18n: Record<
  Lang,
  {
    title: string;
    order: string;
    appearance: string;
    ascending: string;
    descending: string;
    naturalAscending: string;
    naturalDescending: string;
    length: string;
    sourceCaption: string;
    resultCaption: string;
  }
> = {
  zh: {
    title: '版本顺序',
    order: '分类顺序',
    appearance: '出现顺序',
    ascending: '字母升序',
    descending: '字母降序',
    naturalAscending: '自然升序',
    naturalDescending: '自然降序',
    length: '自定义：标签长度',
    sourceCaption: '原始版本行',
    resultCaption: '分类域顺序',
  },
  en: {
    title: 'Version order',
    order: 'Category order',
    appearance: 'Appearance',
    ascending: 'Alphabetical ascending',
    descending: 'Alphabetical descending',
    naturalAscending: 'Natural ascending',
    naturalDescending: 'Natural descending',
    length: 'Custom: label length',
    sourceCaption: 'Source version rows',
    resultCaption: 'Category domain',
  },
};
