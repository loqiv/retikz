import { RetikzLayoutError, RetikzLayoutErrorCode } from '@retikz/layout';
import type { InputOverlayLayoutItem } from '@retikz/layout-vanilla';
import type { ReactItemKeyProps } from '@retikz/react';
import type { FC } from 'react';

import type { LayoutItemChildSource } from '../_shared';
import { LayoutDisplayName } from '../_shared';

/** 对联合类型各分支分别剔除由组件托管的 `child` 与 `key` 字段 */
type OverlayLayoutItemAuthoringProps<TItem> = TItem extends unknown ? Omit<TItem, 'child' | 'key'> : never;

/** `OverlayLayoutItem` 的组件属性，包含叠放子项的对齐或绝对定位模式、偏移、层级、尺寸参与策略及外边距配置，以及内容来源 */
export type OverlayLayoutItemProps = OverlayLayoutItemAuthoringProps<InputOverlayLayoutItem> &
  ReactItemKeyProps &
  LayoutItemChildSource;

/**
 * 声明叠放布局的单个直属子项，必须作为 `OverlayLayout` 的直接子元素使用
 * @description 通过 `children` 传入恰好一个可绘制 JSX 元素，或通过 `ir` 直接传入已构建的 Core IR 节点，
 * 并在属性上配置该子项的对齐或定位模式、偏移量、绘制层级与容器尺寸参与策略
 * @throws {RetikzLayoutError} 被直接渲染在 `OverlayLayout` 之外时抛出
 */
export const OverlayLayoutItem: FC<OverlayLayoutItemProps> = () => {
  throw new RetikzLayoutError({
    code: RetikzLayoutErrorCode.AuthoringInvalid,
    message: 'OverlayLayoutItem must be a direct child of OverlayLayout',
    details: { component: 'OverlayLayoutItem' },
  });
};

OverlayLayoutItem.displayName = LayoutDisplayName.OverlayLayoutItem;
