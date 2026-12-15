import type { Lang } from '@/i18n';

/** TrackLayout 单向求解链流程图双语文案 */
export const solvingFlowI18n = {
  zh: {
    probeSlots: ['初测非空槽位', '跳过 null · 最小高保自然宽'],
    freezeX: ['折流分组并冻结 x', 'solveTrackFlowFrozenX'],
    directionBranch: ['方向与作用域分支', 'vertical 先分列 · horizontal 先定宽'],
    remeasureY: ['按冻结宽重测 y', 'exact(stretch) / bounded 提案'],
    commitLayout: ['锁定最终列/行尺寸', '输出最终行高与基线偏移'],
    noRegroup: ['单向不回溯重分组', '折行增高留在原列，避免震荡'],
  },
  en: {
    probeSlots: ['Probe non-empty slots', 'Skip null · natural x for min height'],
    freezeX: ['Group lines & freeze x', 'solveTrackFlowFrozenX'],
    directionBranch: ['Direction & trackScope', 'vertical groups · horizontal sizes first'],
    remeasureY: ['Remeasure y under x', 'exact(stretch) / bounded x proposal'],
    commitLayout: ['Commit line bounds', 'Final row heights & baselines'],
    noRegroup: ['One-way, no regrouping', 'Wrapped growth stays in column'],
  },
} satisfies Record<Lang, Record<string, readonly [string, string]>>;
