import { RetikzLayoutError, RetikzLayoutErrorCode } from '@retikz/layout';
import type { InputTrackLayoutItem, InputTrackLayoutSlot, TrackLayoutOptions } from '@retikz/layout-vanilla';
import { trackLayoutInputEmbedAdapter } from '@retikz/layout-vanilla';
import type { ReactEmbeddableComponent, ReactInputEmbedContext, ReactItemKeyProps } from '@retikz/react';
import { mapReactItemKey } from '@retikz/react';
import type { ReactElement, ReactNode } from 'react';
import { isValidElement } from 'react';

import { LayoutDisplayName, collectDirectLayoutItems, convertSingleLayoutChild, visitLayoutChildren } from '../_shared';
import { TrackLayoutItem } from './TrackLayoutItem';
import type { TrackLayoutSlotProps } from './TrackLayoutSlot';
import { TrackLayoutSlot } from './TrackLayoutSlot';

/** `TrackLayout` 的组件属性，继承 `TrackLayoutOptions` 的方向、折列、轨道作用域、轨道定义、间距、对齐与辅助参考线配置 */
export type TrackLayoutProps = Omit<TrackLayoutOptions, 'children' | 'key'> &
  ReactItemKeyProps &
  Readonly<{
    /** 可选的自定义来源元数据，由 React 收集器透传并在场景归一化时原样保留，不进入持久化 IR */
    authoring?: unknown;
    /**
     * 轨道布局的直属条目，每项必须为 `TrackLayoutItem`（支持数组与 `Fragment`，自动忽略空值和布尔值）
     * @default []
     */
    children?: ReactNode;
  }>;

/** 收集并校验 `TrackLayoutItem` 内部的所有有序槽位 */
const collectTrackItemSlots = (
  itemChildren: ReactNode,
  itemIndex: number,
  context: ReactInputEmbedContext,
): Array<InputTrackLayoutSlot> => {
  const slots: Array<InputTrackLayoutSlot> = [];
  let nonNullCount = 0;

  visitLayoutChildren(itemChildren, (slotNode, slotIndex) => {
    const slotPrefix = `${context.id}:items:${itemIndex}:slots:${slotIndex}`;
    if (isValidElement(slotNode) && slotNode.type === TrackLayoutSlot) {
      const slotProps = (slotNode as ReactElement<TrackLayoutSlotProps>).props;
      const hasChildren = slotProps.children !== undefined;
      const hasIr = slotProps.ir !== undefined;
      if (hasChildren && hasIr) {
        throw new RetikzLayoutError({
          code: RetikzLayoutErrorCode.AuthoringInvalid,
          message: 'TrackLayoutSlot cannot specify both children and ir',
          details: { itemIndex, slotIndex },
        });
      }

      if (!hasChildren && !hasIr) {
        slots.push(slotProps.justify === undefined ? null : { child: null, justify: slotProps.justify });
        return;
      }

      nonNullCount += 1;
      const childInput = hasIr
        ? slotProps.ir
        : convertSingleLayoutChild(
            slotProps.children,
            slotPrefix,
            'TrackLayout slot must contain exactly one authoring child',
            { itemIndex, slotIndex },
          );
      slots.push(slotProps.justify === undefined ? childInput : { child: childInput, justify: slotProps.justify });
      return;
    }

    nonNullCount += 1;
    slots.push(
      convertSingleLayoutChild(slotNode, slotPrefix, 'TrackLayout slot must contain exactly one authoring child', {
        itemIndex,
        slotIndex,
      }),
    );
  });

  if (slots.length === 0 || nonNullCount === 0) {
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.AuthoringInvalid,
      message: 'TrackLayoutItem must contain at least one non-empty slot',
      details: { itemIndex, slotCount: slots.length },
    });
  }

  return slots;
};

/** 将 `TrackLayout` 的 React 属性转换为 `trackLayoutInputEmbedAdapter` 所需的 `TrackLayoutOptions` */
const createTrackLayoutInput = (props: Readonly<Record<string, unknown>>, context: ReactInputEmbedContext) => {
  const { authoring: _authoring, children, ...input } = mapReactItemKey(props as TrackLayoutProps);
  void _authoring;

  const collected = collectDirectLayoutItems(children, TrackLayoutItem, (itemProps, itemIndex) => {
    const { children: itemChildren, ...rest } = mapReactItemKey(itemProps);
    return {
      ...rest,
      slots: collectTrackItemSlots(itemChildren, itemIndex, context),
    } satisfies InputTrackLayoutItem;
  });

  return { ...input, children: collected } satisfies TrackLayoutOptions;
};

/**
 * 声明多槽轨道布局容器的 React 组件，按轨道同步多槽条目宽度并支持整条自动折列或折行
 * @description 直属子元素须使用 `TrackLayoutItem` 包裹；条目内直接子元素按序映射为槽位，显式空槽或单槽对齐覆写使用 `TrackLayoutSlot`
 */
export const TrackLayout: ReactEmbeddableComponent<TrackLayoutProps> = Object.assign(() => null, {
  displayName: LayoutDisplayName.TrackLayout,
  isTier2Embeddable: true as const,
  inputEmbedAdapter: trackLayoutInputEmbedAdapter,
  createInputEmbedProps: createTrackLayoutInput,
});
