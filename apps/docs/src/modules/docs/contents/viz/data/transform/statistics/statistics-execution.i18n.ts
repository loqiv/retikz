import type { Lang } from '@/i18n';

/** 同步分组宿主下 select 与 summarize 两条独立分支的源码调用链 */
export const statisticsExecutionI18n: Record<
  Lang,
  Readonly<{
    group: readonly [string, string];
    reducerGroup: string;
    selectorGroup: string;
    reducerStages: readonly [
      readonly [string, string],
      readonly [string, string],
      readonly [string, string],
      readonly [string, string],
    ];
    selectorStages: readonly [
      readonly [string, string],
      readonly [string, string],
      readonly [string, string],
      readonly [string, string],
    ];
  }>
> = {
  zh: {
    group: ['按组键分组', 'groupRowsByFields'],
    reducerGroup: 'summarize · Reducer 分支',
    selectorGroup: 'select · Selector 分支',
    reducerStages: [
      ['归约调度', 'computeReducerMetrics'],
      ['解析实现', 'resolveReducerComputation'],
      ['执行归约', 'implementation.reduce'],
      ['组织结果', 'computeSummarize'],
    ],
    selectorStages: [
      ['选择调度', 'computation.select'],
      ['解析实现', 'resolveSelectorComputation'],
      ['执行选行', 'implementation.select'],
      ['组织结果', 'computeSelect'],
    ],
  },
  en: {
    group: ['Group rows', 'groupRowsByFields'],
    reducerGroup: 'summarize · Reducer branch',
    selectorGroup: 'select · Selector branch',
    reducerStages: [
      ['Dispatch reducer', 'computeReducerMetrics'],
      ['Resolve impl', 'resolveReducerComputation'],
      ['Run reduce', 'implementation.reduce'],
      ['Assemble rows', 'computeSummarize'],
    ],
    selectorStages: [
      ['Dispatch selector', 'computation.select'],
      ['Resolve impl', 'resolveSelectorComputation'],
      ['Run select', 'implementation.select'],
      ['Assemble rows', 'computeSelect'],
    ],
  },
};
