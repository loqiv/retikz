import type { Lang } from '@/i18n';

export type PathResolveFlowCopy = {
  srcTheme: readonly [string, string];
  srcPaint: readonly [string, string];
  srcDecorReg: readonly [string, string];
  stylePolicy: readonly [string, string];
  canonPaint: readonly [string, string];
  bindDecor: readonly [string, string];
};

export const pathResolveFlowI18n: Record<Lang, PathResolveFlowCopy> = {
  zh: {
    srcTheme: ['Scope 与主题', 'scopeDefaults · mode'],
    srcPaint: ['资源与排版配置', 'patternRegistry · 字号'],
    srcDecorReg: ['装饰注册表', 'arrow / markRegistry'],
    stylePolicy: ['样式色与策略断言', '混色 · 重叠与断线护栏'],
    canonPaint: ['规范化与资源解析', '步骤 · fill / stroke Paint'],
    bindDecor: ['绑定装饰定义', 'arrowMap · markMap'],
  },
  en: {
    srcTheme: ['Scope & Theme', 'scopeDefaults · mode'],
    srcPaint: ['Paint & text ctx', 'patternRegistry · font'],
    srcDecorReg: ['Decor registries', 'arrow / markRegistry'],
    stylePolicy: ['Colors & policy check', 'Mix · overlap & interrupt'],
    canonPaint: ['Canonicalize & paint', 'Steps · fill / stroke Paint'],
    bindDecor: ['Bind decor providers', 'arrowMap · markMap'],
  },
};
