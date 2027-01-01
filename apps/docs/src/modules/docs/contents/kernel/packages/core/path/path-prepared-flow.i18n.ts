import type { Lang } from '@/i18n';

export type PathPreparedFlowCopy = {
  entry: readonly [string, string];
  hitTargets: readonly [string, string];
  bind: readonly [string, string];
  bound: readonly [string, string];
  hitLayoutAll: readonly [string, string];
  layoutGroup: string;
  hitGeom: readonly [string, string];
  hitMetrics: readonly [string, string];
  hitDecoL: readonly [string, string];
  hitBodyL: readonly [string, string];
  emitGroup: string;
  hitELabels: readonly [string, string];
  hitEMarks: readonly [string, string];
  hitEBody: readonly [string, string];
  hitEWrap: readonly [string, string];
  hitTopEmit: readonly [string, string];
  output: readonly [string, string];
};

export const pathPreparedFlowI18n: Record<Lang, PathPreparedFlowCopy> = {
  zh: {
    entry: ['compilePath', 'res · ctx · prepared?'],
    hitTargets: ['命中 prepared.targetMap', '回写目标 · 跳过查表'],
    bind: ['bindPathTargets', '7 类步骤目标索引'],
    bound: ['BoundPath', 'targets · canonicalPath'],
    hitLayoutAll: ['命中 layout.overall', '须配 targetMap 且经 WeakMap 验真，跳过绑定与布局'],
    layoutGroup: 'prepared.layout 局部切片命中',
    hitGeom: ['geometry', '跳过降级 · 裁剪 · 圆角'],
    hitMetrics: ['metrics / positions', '按需跳过弧长与定位'],
    hitDecoL: ['labels / marks', '逐条命中测量、放置与 Mark 视觉'],
    hitBodyL: ['body', '跳过箭头退缩与断线'],
    emitGroup: 'prepared.emit 局部切片命中',
    hitELabels: ['labels', 'content · overall 逐条'],
    hitEMarks: ['marks', 'content · overall 逐条（含重绑）'],
    hitEBody: ['body / arrows', '命 body 兼跳 arrows'],
    hitEWrap: ['host wrapper', '复用冻结 transforms 副本套宿主分组'],
    hitTopEmit: ['命中 prepared.emit.overall', '须配同空值态 layout.overall 与 targetMap，跳过全部编译'],
    output: ['CompiledPath', 'targetMap · layout · emit · style'],
  },
  en: {
    entry: ['compilePath', 'res · ctx · prepared?'],
    hitTargets: ['prepared.targetMap hit', 'Restore targets · skip lookup'],
    bind: ['bindPathTargets', 'Index 7 target forms'],
    bound: ['BoundPath', 'targets · canonicalPath'],
    hitLayoutAll: ['layout.overall hit', 'Requires targetMap & WeakMap proof; skips bind+layout'],
    layoutGroup: 'prepared.layout partial hits',
    hitGeom: ['geometry', 'Skip lowering · clip · round'],
    hitMetrics: ['metrics / positions', 'Skip lazy arc-length & index'],
    hitDecoL: ['labels / marks', 'Per-item measure, place & mark visual'],
    hitBodyL: ['body', 'Skip pullbacks & splits'],
    emitGroup: 'prepared.emit partial hits',
    hitELabels: ['labels', 'content · overall per item'],
    hitEMarks: ['marks', 'content · overall per item (w/ rebind)'],
    hitEBody: ['body / arrows', 'body hit also skips arrows'],
    hitEWrap: ['host wrapper', 'Clone frozen transforms for host wrap'],
    hitTopEmit: ['prepared.emit.overall hit', 'Requires matching layout.overall & targetMap; skips all'],
    output: ['CompiledPath', 'targetMap · layout · emit · style'],
  },
};
