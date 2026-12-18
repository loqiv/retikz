import type { Lang } from '@/i18n';

/** 分类顺序示例与控件共用文案 */
export const dataModelOrderI18n: Record<
  Lang,
  {
    title: string;
    order: string;
    appearance: string;
    ascending: string;
    descending: string;
    business: string;
    sourceCaption: string;
    resultCaption: string;
  }
> = {
  zh: {
    title: '分类顺序',
    order: '顺序',
    appearance: '数据出现顺序',
    ascending: '字母升序',
    descending: '字母降序',
    business: '业务顺序 S → XL',
    sourceCaption: '原始行（不重排）',
    resultCaption: '分类域顺序',
  },
  en: {
    title: 'Category order',
    order: 'Order',
    appearance: 'Appearance order',
    ascending: 'Alphabetical ascending',
    descending: 'Alphabetical descending',
    business: 'Business order S → XL',
    sourceCaption: 'Source rows (unchanged)',
    resultCaption: 'Category domain',
  },
};
