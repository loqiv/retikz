import type { Lang } from '@/i18n';

/** 自定义拟合控件与表格说明文案 */
export const extensionRegressionI18n: Record<Lang, { title: string; source: string; result: string; offset: string }> =
  {
    zh: {
      title: '过原点拟合',
      source: '观测点',
      result: '预测采样',
      offset: '观测值偏移',
    },
    en: {
      title: 'Fit through origin',
      source: 'Observations',
      result: 'Sampled predictions',
      offset: 'Observation offset',
    },
  };
