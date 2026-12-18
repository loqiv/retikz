import type { Lang } from '@/i18n';

/** 校验策略示例与控件共用文案 */
export const validationPolicyI18n: Record<
  Lang,
  {
    title: string;
    dataset: string;
    clean: string;
    dirty: string;
    allInvalid: string;
    policy: string;
    skip: string;
    sample: string;
    error: string;
    sourceCaption: string;
    resultCaption: string;
    skipContext: string;
    sampleContext: string;
    strictContext: string;
    rejected: string;
    errorPrefix: string;
  }
> = {
  zh: {
    title: '校验策略',
    dataset: '数据场景',
    clean: '全部有效',
    dirty: '少量坏值',
    allInvalid: '目标字段全坏',
    policy: '策略',
    skip: '仅归一化（不校验）',
    sample: '抽样防全空',
    error: '逐值严格校验',
    sourceCaption: '原始数据',
    resultCaption: '校验输出',
    skipContext: '坏值转 undefined',
    sampleContext: '≥1 有效即通过',
    strictContext: '全量逐值检查',
    rejected: '校验未通过',
    errorPrefix: '校验失败',
  },
  en: {
    title: 'Validation policy',
    dataset: 'Dataset',
    clean: 'All valid',
    dirty: 'Partial bad values',
    allInvalid: 'All-bad field',
    policy: 'Policy',
    skip: 'Normalize only (no check)',
    sample: 'Sample non-empty check',
    error: 'Strict per-row check',
    sourceCaption: 'Source rows',
    resultCaption: 'Validated rows',
    skipContext: 'invalid → undefined',
    sampleContext: 'pass if ≥1 valid',
    strictContext: 'check every row',
    rejected: 'Validation failed',
    errorPrefix: 'Validation failed',
  },
};
