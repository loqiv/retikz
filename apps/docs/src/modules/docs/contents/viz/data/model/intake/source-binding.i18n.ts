import type { Lang } from '@/i18n';

/** 数据源绑定示例与控件共用文案 */
export const sourceBindingI18n: Record<
  Lang,
  {
    title: string;
    source: string;
    finance: string;
    nested: string;
    current: string;
    sourceCaption: string;
    resultCaption: string;
    sameNames: string;
    mappedFields: string;
  }
> = {
  zh: {
    title: '字段映射',
    source: '数据源',
    finance: '财务数据 · 顶层异名',
    nested: '嵌套对象 · pricing.amount',
    current: '当前销售 · 同名直读',
    sourceCaption: '原始数据',
    resultCaption: '归一化结果',
    sameNames: '同名直接读取',
    mappedFields: 'period / amount 映射',
  },
  en: {
    title: 'Field mapping',
    source: 'Data source',
    finance: 'Finance · renamed keys',
    nested: 'Nested · pricing.amount',
    current: 'Current sales · matching keys',
    sourceCaption: 'Source rows',
    resultCaption: 'Normalized rows',
    sameNames: 'same-name lookup',
    mappedFields: 'map period / amount',
  },
};
