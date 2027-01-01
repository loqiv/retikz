import type { Lang } from '@/i18n';

export const ribbonCapsI18n = {
  zh: {
    round: 'round 圆头',
    bulge: 'arc(bulge) 拱弧',
    arrowAlign: 'arrow(align) 对齐',
    arrowExtend: 'arrow(extend) 外延',
    chevron: 'chevron 折角 + 束腰',
    edges: 'strokeSides="edges"',
  },
  en: {
    round: 'round cap',
    bulge: 'arc(bulge)',
    arrowAlign: 'arrow(align)',
    arrowExtend: 'arrow(extend)',
    chevron: 'chevron + waist',
    edges: 'strokeSides="edges"',
  },
} as const satisfies Record<Lang, Record<string, string>>;
