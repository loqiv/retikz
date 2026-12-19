import type { Lang } from '@/i18n';

/** 变换链组装与执行的阶段标签 */
export const computationChainI18n: Record<
  Lang,
  Readonly<{
    groupCaption: string;
    check: readonly [string, string];
    pass: readonly [string, string];
    error: readonly [string, string];
  }>
> = {
  zh: {
    groupCaption: '候选变换声明',
    check: ['整链语义预检', '声明顺序 · 输入字段 · 输出模型'],
    pass: ['校验通过', '无冲突 · 可执行'],
    error: ['抛出错误', '存在冲突 · 提前拦截'],
  },
  en: {
    groupCaption: 'Transform stages',
    check: ['Chain semantic preflight', 'declared order · inputs · output model'],
    pass: ['Validation passes', 'no conflict · ready to run'],
    error: ['Throw an error', 'conflict found · fail fast'],
  },
};
