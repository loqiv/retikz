import type { Lang } from '@/i18n';

export type PathCompileFlowCopy = {
  entry: readonly [string, string];
  fastEmit: readonly [string, string];
  bind: readonly [string, string];
  prepTargets: readonly [string, string];
  bound: readonly [string, string];
  hostGroup: string;
  builtinStroke: readonly [string, string];
  snapshot: readonly [string, string];
  prepStroke: readonly [string, string];
  output: readonly [string, string];
};

export const pathCompileFlowI18n: Record<Lang, PathCompileFlowCopy> = {
  zh: {
    entry: ['compilePath', 'PathResolution · 上下文'],
    fastEmit: ['命中 prepared.emit.overall', '校验配齐 layout.overall 与 targetMap 后直接返回'],
    bind: ['layoutPath', '绑定目标 · 几何/装饰布局 · 宿主变换'],
    prepTargets: ['prepared.targetMap / layout', '按需跳过目标绑定或布局切片'],
    bound: ['PreparedPathLayout', 'overall (CompiledPathLayout) | null · 子切片'],
    hostGroup: '路径绘制与包装（emitPath）',
    builtinStroke: ['三路图元发射', 'body / arrows · labels · marks'],
    snapshot: ['wrapPathPrimitiveOutput', '复用 transforms 副本包装身份与元数据'],
    prepStroke: ['prepared.emit', 'body / arrows / labels / marks 切片复用'],
    output: ['CompiledPath', 'targetMap · layout · emit · style'],
  },
  en: {
    entry: ['compilePath', 'PathResolution · context'],
    fastEmit: ['prepared.emit.overall hit', 'Verify matching layout.overall & targetMap, then return'],
    bind: ['layoutPath', 'Bind targets · geometry/decor layout · transforms'],
    prepTargets: ['prepared.targetMap / layout', 'Skip target binding or layout slices on hit'],
    bound: ['PreparedPathLayout', 'overall (CompiledPathLayout) | null · slices'],
    hostGroup: 'Path emit & wrap (emitPath)',
    builtinStroke: ['3-lane primitive emit', 'body / arrows · labels · marks'],
    snapshot: ['wrapPathPrimitiveOutput', 'Clone transforms, attach identity & meta'],
    prepStroke: ['prepared.emit', 'body / arrows / labels / marks slice reuse'],
    output: ['CompiledPath', 'targetMap · layout · emit · style'],
  },
};
