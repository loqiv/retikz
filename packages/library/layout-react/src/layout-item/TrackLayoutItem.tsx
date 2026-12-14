import type { IRTrackLayoutItem } from '@retikz/layout';
import { RetikzLayoutError, RetikzLayoutErrorCode } from '@retikz/layout';
import type { FC, ReactNode } from 'react';

import { LayoutDisplayName } from '../display-name';

/** `TrackLayoutItem` 的组件属性，包含条目的稳定标识、外边距、条目级纵轴对齐及按序对应槽位的子元素 */
export type TrackLayoutItemProps = Omit<IRTrackLayoutItem, 'key' | 'kind' | 'slots'> &
  Readonly<{
    /** 当前条目在轨道流容器内的稳定标识，对应 IR 的 `key` 字段；省略时由布局引擎按位置自动生成，不会读取 React 保留的 `key` 属性 */
    itemKey?: string;
    /** 按从左到右顺序映射到槽位 `0..k-1` 的直接 JSX 子元素（透明展开 `Fragment` 与数组，忽略直接 `null`/`undefined`/布尔值；显式空槽或单槽覆写使用 `TrackLayoutSlot`） */
    children?: ReactNode;
  }>;

/**
 * 声明多槽轨道流布局的单个条目，必须作为 `TrackLayout` 的直接子元素使用
 * @throws {RetikzLayoutError} 被直接渲染在 `TrackLayout` 之外时抛出
 */
export const TrackLayoutItem: FC<TrackLayoutItemProps> = () => {
  throw new RetikzLayoutError({
    code: RetikzLayoutErrorCode.AuthoringInvalid,
    message: 'TrackLayoutItem must be a direct child of TrackLayout',
    details: { component: 'TrackLayoutItem' },
  });
};

TrackLayoutItem.displayName = LayoutDisplayName.TrackLayoutItem;
