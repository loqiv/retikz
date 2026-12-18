import type { Lang } from '@/i18n';

export type PathEmitDefinedCopy = {
  entry: readonly [string, string];
  ctx: readonly [string, string];
  compileGroup: string;
  builtin: readonly [string, string];
  custom: readonly [string, string];
  snapshot: readonly [string, string];
  nullCase: readonly [string, string];
  output: readonly [string, string];
};

export const pathEmitDefinedI18n: Record<Lang, PathEmitDefinedCopy> = {
  zh: {
    entry: ['emitDefinedPath', 'boundRes · ctx · selection · stroke?'],
    ctx: ['PathDefinitionEmitContext', '懒加载 appearance · emitPart · 过期守卫'],
    compileGroup: 'definition.emit(ctx, outputInput)',
    builtin: ['内置 strokePath', 'emitPart 驱动 emitStrokePath'],
    custom: ['自定义 kind', '自绘或按需 emitPart（克隆隔离）'],
    snapshot: ['校验与宿主包装', '资源/clip 快照 · 复用 selection.transforms'],
    nullCase: ['layout === null 短路', '已在 compilePath 提前返回 emit: null'],
    output: ['{ primitives, stroke? }', '回填已冻结的 layout.boundsPoints'],
  },
  en: {
    entry: ['emitDefinedPath', 'boundRes · ctx · selection · stroke?'],
    ctx: ['PathDefinitionEmitContext', 'Lazy appearance · emitPart · expiry guard'],
    compileGroup: 'definition.emit(ctx, outputInput)',
    builtin: ['Built-in strokePath', 'emitPart drives emitStrokePath'],
    custom: ['Custom kind', 'Custom draw or cloned emitPart'],
    snapshot: ['Validate & host wrap', 'Resource/clip guard · reuse transforms'],
    nullCase: ['null layout bypass', 'Returned as emit: null in compilePath'],
    output: ['{ primitives, stroke? }', 'Pairs with frozen layout.boundsPoints'],
  },
};
