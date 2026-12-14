import type { Lang } from '@/i18n';

/** 容器与子项几何边界示意图的双语文案 */
export const boundsFigureI18n = {
  zh: {
    containerTitle: '容器两层边界',
    containerAlloc: 'container.allocationBounds',
    padding: 'padding',
    containerContent: 'container.contentBounds',
    itemTitle: '子项四类边界',
    marginBounds: 'item.marginBounds',
    slotBounds: 'item.slotBounds',
    itemAlloc: 'item.allocationBounds',
    visualBounds: 'item.visualBounds（含描边 / 阴影）',
  },
  en: {
    containerTitle: 'Two container bounds',
    containerAlloc: 'container.allocationBounds',
    padding: 'padding',
    containerContent: 'container.contentBounds',
    itemTitle: 'Four item bounds',
    marginBounds: 'item.marginBounds',
    slotBounds: 'item.slotBounds',
    itemAlloc: 'item.allocationBounds',
    visualBounds: 'item.visualBounds (with stroke / shadow)',
  },
} as const satisfies Record<Lang, Record<string, string>>;
