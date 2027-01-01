import type { Lang } from '@/i18n';

export const pathFlowI18n = {
  zh: {
    ir: ['IRPath', '步骤 · 装饰与样式'],
    resolveCtx: ['PathResolveContext', '默认配置 · 主题 · 注册表'],
    resolve: ['resolvePath', '策略校验 · 装饰绑定'],
    resolution: ['PathResolution', '规范化配置 + 装饰'],
    compileCtx: ['PathCompileContext', '目标求值 · 测量 · 资源登记'],
    bind: ['layoutPath', '绑定目标 · 布局与冻结变换'],
    emit: ['emitPath', '绘制图元 · 宿主包装'],
    compiled: ['CompiledPath', '目标 · 布局与绘制分片'],
    prepared: ['PreparedPathCompilation', '跳过 targetMap / layout / emit'],
  },
  en: {
    ir: ['IRPath', 'Steps, marks & style'],
    resolveCtx: ['PathResolveContext', 'Defaults · theme · registries'],
    resolve: ['resolvePath', 'Policy · bind decors'],
    resolution: ['PathResolution', 'Canonical + decors'],
    compileCtx: ['PathCompileContext', 'Targets · measure · paints'],
    bind: ['layoutPath', 'Bind targets · layout & transforms'],
    emit: ['emitPath', 'Emit primitives · host wrap'],
    compiled: ['CompiledPath', 'Targets, layout & emit slices'],
    prepared: ['PreparedPathCompilation', 'Skip targetMap / layout / emit'],
  },
} as const satisfies Record<Lang, Record<string, readonly [string, string]>>;
