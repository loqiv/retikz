import type { Lang } from '@/i18n';

export type CompositeCompileFlowCopy = {
  entry: readonly [string, string];
  contrib: readonly [string, string];
  probe: readonly [string, string];
  runtime: readonly [string, string];
  emitGroup: string;
  childrenOut: readonly [string, string];
  patchesOut: readonly [string, string];
  preflight: readonly [string, string];
  output: readonly [string, string];
};

export const compositeCompileFlowI18n: Record<Lang, CompositeCompileFlowCopy> = {
  zh: {
    entry: ['prepare(ir, ctx, memo?)', 'getOrCreateChild · 声明稳定结构'],
    contrib: ['layout · contribution', 'tryMeasureChild · 仅返请求轴尺寸'],
    probe: ['layout · 局部求解', 'tryLayoutChild · placements · 事实/投影'],
    runtime: ['绑定与派生环境', 'runtimeInput · withScope · provideContext'],
    emitGroup: 'compose(structure, selected, ctx, memo?)',
    childrenOut: ['全量 children', 'placeChild(layout) · createScope'],
    patchesOut: ['局部 patches + memo', '仅 canPatch 排他基线可用'],
    preflight: ['Preflight 预检', '选中项单次放置 · key · artifact 校验'],
    output: ['返回宿主 / 提交', '尺寸贡献 · Scene 子树 · artifact'],
  },
  en: {
    entry: ['prepare(ir, ctx, memo?)', 'getOrCreateChild · stable structure'],
    contrib: ['layout · contribution', 'tryMeasureChild · requested axis only'],
    probe: ['layout · local solve', 'tryLayoutChild · placements · facts/projection'],
    runtime: ['Bindings & scopes', 'runtimeInput · withScope · provideContext'],
    emitGroup: 'compose(structure, selected, ctx, memo?)',
    childrenOut: ['Full children', 'placeChild(layout) · createScope'],
    patchesOut: ['Local patches + memo', 'Requires exclusive canPatch'],
    preflight: ['Preflight check', 'Single placeChild · keys · artifact'],
    output: ['Return / commit', 'Contribution · Scene subtree · artifact'],
  },
};
