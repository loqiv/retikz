import type { ValueOf } from '@retikz/foundation';

/** Layout React 容器与子项组件在开发工具和错误诊断中显示的 `displayName` 常量表 */
export const LayoutDisplayName = {
  FlexLayout: 'RetikzLayoutFlexLayout',
  FlexLayoutItem: 'RetikzLayoutFlexLayoutItem',
  GridLayout: 'RetikzLayoutGridLayout',
  GridLayoutItem: 'RetikzLayoutGridLayoutItem',
  OverlayLayout: 'RetikzLayoutOverlayLayout',
  OverlayLayoutItem: 'RetikzLayoutOverlayLayoutItem',
  TrackLayout: 'RetikzLayoutTrackLayout',
  TrackLayoutItem: 'RetikzLayoutTrackLayoutItem',
  TrackLayoutSlot: 'RetikzLayoutTrackLayoutSlot',
} as const;

/** Layout React 组件显示名称取值 */
export type LayoutDisplayName = ValueOf<typeof LayoutDisplayName>;
