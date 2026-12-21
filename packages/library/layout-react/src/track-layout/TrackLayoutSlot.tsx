import type { LayoutAlignment } from '@retikz/layout';
import { RetikzLayoutError, RetikzLayoutErrorCode } from '@retikz/layout';
import type { FC } from 'react';

import type { LayoutItemChildSource } from '../_shared';
import { LayoutDisplayName } from '../_shared';

/** `TrackLayoutSlot` 的组件属性，静态限定为空槽、`children` 或 `ir` 三种互斥形态，并支持覆写单槽水平对齐 */
export type TrackLayoutSlotProps = Readonly<{
  /** 可选的单槽水平对齐覆写，优先于轨道默认对齐 */
  justify?: LayoutAlignment;
}> &
  (
    | Readonly<{
        /** 省略 `children` 与 `ir` 表示显式空槽占位 */
        children?: never;
        /** 省略 `children` 与 `ir` 表示显式空槽占位 */
        ir?: never;
      }>
    | LayoutItemChildSource
  );

/**
 * 声明多槽轨道条目中的单个显式槽位，必须作为 `TrackLayoutItem` 的直接子元素使用
 * @description 省略 `children` 与 `ir` 时表示显式空槽占位；提供单槽内容时可附带 `justify` 覆写该槽的水平对齐方式
 * @throws {RetikzLayoutError} 被直接渲染在 `TrackLayoutItem` 之外时抛出
 */
export const TrackLayoutSlot: FC<TrackLayoutSlotProps> = () => {
  throw new RetikzLayoutError({
    code: RetikzLayoutErrorCode.AuthoringInvalid,
    message: 'TrackLayoutSlot must be a direct child of TrackLayoutItem',
    details: { component: 'TrackLayoutSlot' },
  });
};

TrackLayoutSlot.displayName = LayoutDisplayName.TrackLayoutSlot;
