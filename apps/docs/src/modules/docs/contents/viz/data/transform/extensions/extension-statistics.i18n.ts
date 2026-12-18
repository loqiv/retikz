import type { Lang } from '@/i18n';

/** 自定义算子示例与控件共用文案 */
export const extensionStatisticsI18n: Record<
  Lang,
  {
    title: string;
    operator: string;
    reducer: string;
    selector: string;
    sourceCaption: string;
    reducerCaption: string;
    selectorCaption: string;
  }
> = {
  zh: {
    title: '自定义算子',
    operator: '算子',
    reducer: '归约器 · midpoint',
    selector: '选择器 · closest-to-mean',
    sourceCaption: '分组分数',
    reducerCaption: '汇总结果',
    selectorCaption: '选中原始行',
  },
  en: {
    title: 'Custom operators',
    operator: 'Operator',
    reducer: 'Reducer · midpoint',
    selector: 'Selector · closest-to-mean',
    sourceCaption: 'Grouped scores',
    reducerCaption: 'Summarized rows',
    selectorCaption: 'Selected source rows',
  },
};
