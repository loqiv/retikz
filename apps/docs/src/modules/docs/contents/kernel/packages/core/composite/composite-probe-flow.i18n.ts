import type { Lang } from '@/i18n';

export type CompositeProbeFlowCopy = {
  entry: readonly [string, string];
  probeGroup: string;
  measure: readonly [string, string];
  layout: readonly [string, string];
  failRaise: readonly [string, string];
  queryTargets: readonly [string, string];
  probed: readonly [string, string];
  commitGroup: string;
  replay: readonly [string, string];
  createScope: readonly [string, string];
  output: readonly [string, string];
};

export const compositeProbeFlowI18n: Record<Lang, CompositeProbeFlowCopy> = {
  zh: {
    entry: ['layout(structure, request, ctx)', '按 proposal 探索子布局'],
    probeGroup: '局部求解（不污染正式输出）',
    measure: ['tryMeasureChild', '按 x / y / both 测量尺寸贡献'],
    layout: ['tryLayoutChild', '局部求解并返回子布局句柄'],
    failRaise: ['failed 分支', '更换候选或 raise(failure) 上抛'],
    queryTargets: ['resolvePathTargets / VisualBounds', '按需查目标点与视觉包络'],
    probed: ['LayoutChildHandle', '可读占位 · 对齐线 · 领域投影'],
    commitGroup: '选中后在 compose 阶段落地',
    replay: ['placeChild(handle)', '消费 placements 选中项 · 单次放置'],
    createScope: ['createScope(props, children)', '需继承/主题/命名空间时'],
    output: ['children[]', '提交给宿主输出'],
  },
  en: {
    entry: ['layout(structure, request, ctx)', 'Explore child layouts'],
    probeGroup: 'Local solving (no drawing commit)',
    measure: ['tryMeasureChild', 'Measure x / y / both contribution'],
    layout: ['tryLayoutChild', 'Solve locally & return handle'],
    failRaise: ['failed branch', 'Try another candidate or raise()'],
    queryTargets: ['resolvePathTargets / VisualBounds', 'Query targets & visual bounds'],
    probed: ['LayoutChildHandle', 'Read bounds · guides · projection'],
    commitGroup: 'Emit selected layout in compose',
    replay: ['placeChild(handle)', 'Consume selected placement · once'],
    createScope: ['createScope(props, children)', 'Full inheritance/theme/namespace'],
    output: ['children[]', 'Hand to host commit'],
  },
};
