import type { Lang } from '@/i18n';

export const compositeFlowI18n = {
  zh: {
    ir: ['IRComposite', '两级键 + JSON 载荷'],
    registry: ['CompositeRegistry', 'namespace → type 两级注册表'],
    groupCaption: 'Core 纯解析',
    bind: ['bindComposite', '按 namespace/type 查表'],
    resolve: ['resolveComposite', '经 definition.schema 校验'],
    resolution: ['CompositeResolution', '绑定定义 + 解析后载荷'],
    ctx: ['三阶段窄上下文', 'Reconciler 注入 · 逐段收窄'],
    compileCaption: '三阶段回调',
    prepare: ['prepare', '声明稳定子位置句柄'],
    layout: ['layout', '按提案求贡献或局部布局'],
    compose: ['compose', '仅选中时交付输出与产物'],
    result: ['LayoutResult / Output', '布局答案与最终正式输出'],
  },
  en: {
    ir: ['IRComposite', 'Keys + JSON payload'],
    registry: ['CompositeRegistry', 'namespace → type registry'],
    groupCaption: 'Core resolution',
    bind: ['bindComposite', 'Lookup namespace/type'],
    resolve: ['resolveComposite', 'Validate via schema'],
    resolution: ['CompositeResolution', 'Bound def + parsed IR'],
    ctx: ['Staged contexts', 'Injected by Reconciler'],
    compileCaption: 'Staged callbacks',
    prepare: ['prepare', 'Declare stable child handles'],
    layout: ['layout', 'Solve contribution or local layout'],
    compose: ['compose', 'Emit output & artifact if selected'],
    result: ['LayoutResult / Output', 'Layout answer & final output'],
  },
} as const satisfies Record<
  Lang,
  {
    ir: readonly [string, string];
    registry: readonly [string, string];
    groupCaption: string;
    bind: readonly [string, string];
    resolve: readonly [string, string];
    resolution: readonly [string, string];
    ctx: readonly [string, string];
    compileCaption: string;
    prepare: readonly [string, string];
    layout: readonly [string, string];
    compose: readonly [string, string];
    result: readonly [string, string];
  }
>;
