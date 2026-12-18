import type { Lang } from '@/i18n';

/** 一次布局事务主链与丢弃分支的双语文案 */
export const transactionFlowI18n = {
  zh: {
    parse: ['解析与规范化', 'Schema / 盒模型规范化'],
    probe: ['按需测量与试算', 'tryMeasureChild / tryLayoutChild'],
    solve: ['求解与选择', '尺寸 / 槽位 / 平移'],
    unused: ['未选候选', '丢弃，无副产物'],
    replay: ['回放与作用域包装', 'replay / createLayoutScope'],
    publish: ['发布结果', 'Scene + LayoutArtifact'],
  },
  en: {
    parse: ['Parse & normalize', 'Schema / box defaults'],
    probe: ['Measure & probe', 'tryMeasureChild / tryLayoutChild'],
    solve: ['Solve & select', 'Sizes / slots / offsets'],
    unused: ['Unused candidates', 'Dropped, no side effects'],
    replay: ['Replay & wrap scope', 'replay / createLayoutScope'],
    publish: ['Publish result', 'Scene + LayoutArtifact'],
  },
} as const satisfies Record<Lang, Record<string, readonly [string, string]>>;
