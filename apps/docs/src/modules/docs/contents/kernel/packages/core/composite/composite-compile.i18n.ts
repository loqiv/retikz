import type { FunctionBodyItem } from '@retikz/standard/block';

import type { Lang } from '@/i18n';

/** Composite 双向编译协议 Block 流程图的多语言文本 */
export const compositeCompileI18n: Record<
  Lang,
  {
    resDesc: string;
    ctxDesc: string;
    ccDesc: string;
    ccBody: ReadonlyArray<FunctionBodyItem<never>>;
    outDesc: string;
    measureDesc: string;
    measureBody: ReadonlyArray<FunctionBodyItem<never>>;
    layoutDesc: string;
    layoutBody: ReadonlyArray<FunctionBodyItem<never>>;
    placeDesc: string;
    placeBody: ReadonlyArray<FunctionBodyItem<never>>;
  }
> = {
  zh: {
    resDesc: 'prepare 产出的稳定结构，跨提案共享',
    ctxDesc: '按需查询、事实缓存与投影读写',
    ccDesc: '按请求返回尺寸贡献或局部布局',
    ccBody: [
      { label: 'request.kind === contribution', value: '仅算请求轴尺寸贡献，不构造输出' },
      { id: 'cc-measure', label: 'context.tryMeasureChild', value: '按提案探查子项 x / y / both 贡献' },
      { id: 'cc-layout', label: 'context.tryLayoutChild', value: '求解局部子布局并在 placements 声明环境/裁剪' },
      { id: 'cc-place', label: 'compose → placeChild', value: '仅在最终选中时放置已选子布局' },
    ],
    outDesc: '尺寸贡献或局部布局',
    measureDesc: '轻量尺寸贡献探查',
    measureBody: [
      { label: '按轴求值', value: 'x / y / both 独立缓存，不提交图元' },
      { label: '返回结果', value: 'resolved(contribution) | failed' },
    ],
    layoutDesc: '求解子项局部布局',
    layoutBody: [
      { label: '返回句柄', value: 'resolved(LayoutChildHandle) | failed' },
      { label: '查询接口', value: 'getAllocationBounds · getSlotSize · getChildProjection' },
    ],
    placeDesc: '在 compose 中消费选中布局',
    placeBody: [
      { label: '单次放置', value: '只传 LayoutChildHandle，须且仅能放一次' },
      { label: '变换与裁剪', value: '已由 layout.placements 的 environment / clip 固定' },
    ],
  },
  en: {
    resDesc: 'Stable structure from prepare, shared across proposals',
    ctxDesc: 'Local queries, layout facts & projections',
    ccDesc: 'Solve the requested local geometry',
    ccBody: [
      { label: 'request.kind === contribution', value: 'Return requested axis size; no drawing' },
      { id: 'cc-measure', label: 'context.tryMeasureChild', value: 'Probe child x / y / both contribution' },
      { id: 'cc-layout', label: 'context.tryLayoutChild', value: 'Solve child layout; set env/clip in placements' },
      { id: 'cc-place', label: 'compose → placeChild', value: 'Place selected layouts once when committed' },
    ],
    outDesc: 'Axis contribution or local layout',
    measureDesc: 'Lightweight size contribution probe',
    measureBody: [
      { label: 'Per-axis query', value: 'Caches x / y / both separately; no primitives' },
      { label: 'Result', value: 'resolved(contribution) | failed' },
    ],
    layoutDesc: 'Solve local child layout',
    layoutBody: [
      { label: 'Handle output', value: 'resolved(LayoutChildHandle) | failed' },
      { label: 'Inspectors', value: 'getAllocationBounds · getSlotSize · getChildProjection' },
    ],
    placeDesc: 'Consume selected layout in compose',
    placeBody: [
      { label: 'Single placement', value: 'Takes LayoutChildHandle only; place exactly once' },
      { label: 'Env & clip', value: 'Already fixed by layout.placements' },
    ],
  },
};
