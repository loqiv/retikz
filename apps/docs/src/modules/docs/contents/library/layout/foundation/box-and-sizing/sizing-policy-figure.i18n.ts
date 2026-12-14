import type { Lang } from '@/i18n';

/** 容器双轴尺寸策略对照图的双语文案 */
export const sizingPolicyFigureI18n = {
  zh: {
    parentRuler: '父级有限空间 = 240',
    contentRuler: '子内容自然宽 = 120',
    contentSub: '默认策略',
    contentRes: '分配 = 120（紧贴内容）',
    contentHint: '再受 min / max 与父区间钳制',
    fixedSub: 'value: 180',
    fixedRes: '分配 = 180（强制取 value）',
    fixedHint: '忽略内容贡献与父级提案',
    fillSub: '依赖有限父空间',
    fillRes: '分配 = 240（吃满父上限）',
    fillHint: '父提案无上限时直接报错',
    note: 'x 与 y 双轴各自独立求解；若父提案为 exact，content 会采用父级精确值并按 [min, max] 钳制。',
  },
  en: {
    parentRuler: 'Parent finite space = 240',
    contentRuler: 'Natural content = 120',
    contentSub: 'Default policy',
    contentRes: 'Allocated = 120 (fits content)',
    contentHint: 'Clamped by min/max & parent range',
    fixedSub: 'value: 180',
    fixedRes: 'Allocated = 180 (uses value)',
    fixedHint: 'Ignores content & parent proposal',
    fillSub: 'Needs finite parent',
    fillRes: 'Allocated = 240 (fills parent)',
    fillHint: 'Throws if parent is unbounded',
    note: 'x and y resolve independently; under an exact parent proposal, content takes that exact value clamped to [min, max].',
  },
} as const satisfies Record<Lang, Record<string, string>>;
