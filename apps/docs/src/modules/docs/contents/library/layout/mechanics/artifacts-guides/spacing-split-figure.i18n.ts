import type { Lang } from '@/i18n';

/** 固定间距与剩余空间拆分示意图的双语文案 */
export const spacingSplitFigureI18n = {
  zh: {
    topRuler: "内容区宽 = 360（gap: 20, justifyContent: 'space-around'）",
    itemA: '子项 A（100）',
    itemB: '子项 B（100）',
    intervalNote: '相邻空隙 90 → 35 (distributed) + 20 (gap 居中) + 35 (distributed)',
    legendGap: "kind: 'gap'（固定间距）",
    legendDist: "kind: 'distributed'（剩余空间分布）",
    orderNote: 'spacing 数组按主轴起点依次产出 5 段：[35, 35, 20, 35, 35]',
  },
  en: {
    topRuler: "Content width = 360 (gap: 20, justifyContent: 'space-around')",
    itemA: 'Item A (100)',
    itemB: 'Item B (100)',
    intervalNote: 'Interval 90 → 35 (distributed) + 20 (centered gap) + 35 (distributed)',
    legendGap: "kind: 'gap' (fixed gap)",
    legendDist: "kind: 'distributed' (free space)",
    orderNote: 'spacing emits 5 segments in axis order: [35, 35, 20, 35, 35]',
  },
} as const satisfies Record<Lang, Record<string, string>>;
