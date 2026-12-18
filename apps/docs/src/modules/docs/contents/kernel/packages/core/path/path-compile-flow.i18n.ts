import type { Lang } from '@/i18n';

export type PathCompileFlowCopy = {
  entry: readonly [string, string];
  fastEmit: readonly [string, string];
  bind: readonly [string, string];
  prepTargets: readonly [string, string];
  bound: readonly [string, string];
  hostGroup: string;
  builtinStroke: readonly [string, string];
  customKind: readonly [string, string];
  snapshot: readonly [string, string];
  prepStroke: readonly [string, string];
  output: readonly [string, string];
};

export const pathCompileFlowI18n: Record<Lang, PathCompileFlowCopy> = {
  zh: {
    entry: ['compilePath', 'PathResolution · 上下文'],
    fastEmit: ['命中 prepared.emit', '校验配齐 layout 与 targetMap 后直接返回缓存输出'],
    bind: ['layoutPath', '绑定目标 · definition.layout · 冻结变换'],
    prepTargets: ['prepared.layout / targetMap', '按需跳过目标绑定或定义布局'],
    bound: ['PreparedPathLayout', 'boundsPoints · selection | null'],
    hostGroup: 'emitDefinedPath（受控发射边界）',
    builtinStroke: ['内置 strokePath.emit', 'emitPart 消费描边分片'],
    customKind: ['自定义 definition.emit', '自绘或按需 emitPart'],
    snapshot: ['校验与宿主包装', '资源/clip 校验 · 复用 transforms'],
    prepStroke: ['prepared.stroke', '内置描边 layout / emit 分片复用'],
    output: ['CompiledPath', 'targetMap · layout · emit | null · stroke?'],
  },
  en: {
    entry: ['compilePath', 'PathResolution · context'],
    fastEmit: ['prepared.emit hit', 'Verify matching layout & targetMap, then return'],
    bind: ['layoutPath', 'Bind targets · definition.layout · transforms'],
    prepTargets: ['prepared.layout / targetMap', 'Skip target binding or layout on hit'],
    bound: ['PreparedPathLayout', 'boundsPoints · selection | null'],
    hostGroup: 'emitDefinedPath (controlled emit boundary)',
    builtinStroke: ['Builtin strokePath.emit', 'Consume stroke part via emitPart'],
    customKind: ['Custom definition.emit', 'Custom draw or emitPart on demand'],
    snapshot: ['Validate & host wrap', 'Resource/clip guard · reuse transforms'],
    prepStroke: ['prepared.stroke', 'Builtin stroke layout/emit slice reuse'],
    output: ['CompiledPath', 'targetMap · layout · emit | null · stroke?'],
  },
};
