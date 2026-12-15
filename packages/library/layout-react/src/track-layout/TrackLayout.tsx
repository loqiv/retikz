import { LayoutItemKind, RetikzLayoutError, RetikzLayoutErrorCode } from '@retikz/layout';
import type { InputTrackLayoutItem, InputTrackLayoutSlot, TrackLayoutOptions } from '@retikz/layout-vanilla';
import { trackLayoutInputEmbedAdapter } from '@retikz/layout-vanilla';
import type { ReactInputEmbedContext, ReactItemKeyProps } from '@retikz/react';
import { convertReactToInputScene, mapReactItemKey } from '@retikz/react';
import type { FC, ReactElement, ReactNode } from 'react';
import { isValidElement } from 'react';

import type { LayoutEmbeddableComponent } from '../_shared';
import { visitLayoutChildren } from '../_shared';
import { LayoutDisplayName } from '../display-name';
import type { TrackLayoutItemProps, TrackLayoutSlotProps } from '../layout-item';
import { TrackLayoutItem, TrackLayoutSlot } from '../layout-item';

/** `TrackLayout` 的组件属性，继承 `TrackLayoutOptions` 的方向、折列、轨道作用域、轨道定义、间距、对齐与辅助参考线配置 */
export type TrackLayoutProps = Omit<TrackLayoutOptions, 'children' | 'key'> &
  ReactItemKeyProps &
  Readonly<{
    /** 可选的自定义来源元数据，由 React 收集器透传并在场景归一化时原样保留，不进入持久化 IR */
    authoring?: unknown;
    /**
     * 轨道流布局的直属条目，每项必须为 `TrackLayoutItem`（支持数组与 `Fragment`，自动忽略空值和布尔值）
     * @default []
     */
    children?: ReactNode;
  }>;

/** 将单个槽位对应的 JSX 子节点解析为恰好一个 Vanilla 输入节点 */
const resolveSingleSlotChild = (node: ReactNode, embedIdPrefix: string, itemIndex: number, slotIndex: number) => {
  const input = convertReactToInputScene(node, { embedIdPrefix });
  if (input.children.length !== 1) {
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.AuthoringInvalid,
      message: 'TrackLayout slot must contain exactly one authoring child',
      details: { childCount: input.children.length, itemIndex, slotIndex },
    });
  }
  return input.children[0];
};

/** 收集并校验 `TrackLayoutItem` 内部的所有有序槽位 */
const collectTrackItemSlots = (
  itemChildren: ReactNode,
  itemIndex: number,
  context: ReactInputEmbedContext,
): Array<InputTrackLayoutSlot> => {
  const slots: Array<InputTrackLayoutSlot> = [];
  let nonNullCount = 0;

  visitLayoutChildren(itemChildren, (slotNode, slotIndex) => {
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
        : resolveSingleSlotChild(
            slotProps.children,
            `${context.id}:items:${itemIndex}:slots:${slotIndex}`,
            itemIndex,
            slotIndex,
          );
      slots.push(slotProps.justify === undefined ? childInput : { child: childInput, justify: slotProps.justify });
      return;
    }

    nonNullCount += 1;
    slots.push(
      resolveSingleSlotChild(slotNode, `${context.id}:items:${itemIndex}:slots:${slotIndex}`, itemIndex, slotIndex),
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

  const collected: Array<InputTrackLayoutItem> = [];
  visitLayoutChildren(children, (child, itemIndex) => {
    if (!isValidElement(child) || child.type !== TrackLayoutItem) {
      throw new RetikzLayoutError({
        code: RetikzLayoutErrorCode.AuthoringInvalid,
        message: `Layout container expects ${LayoutDisplayName.TrackLayoutItem} as a direct child`,
        details: { expectedComponent: LayoutDisplayName.TrackLayoutItem, index: itemIndex },
      });
    }

    const itemProps = (child as ReactElement<TrackLayoutItemProps>).props;
    const { children: itemChildren, itemKey, ...rest } = itemProps;
    collected.push({
      ...rest,
      kind: LayoutItemKind.Track,
      ...(itemKey === undefined ? {} : { key: itemKey }),
      slots: collectTrackItemSlots(itemChildren, itemIndex, context),
    });
  });

  return { ...input, children: collected } satisfies TrackLayoutOptions;
};

const TrackLayoutComponent: FC<TrackLayoutProps> = () => null;

/**
 * 声明多槽轨道流布局容器的 React 组件，按轨道同步多槽条目宽度并支持整条自动折列或折行
 * @description 直属子元素须使用 `TrackLayoutItem` 包裹；条目内直接子元素按序映射为槽位，显式空槽或单槽对齐覆写使用 `TrackLayoutSlot`
 */
export const TrackLayout = TrackLayoutComponent as LayoutEmbeddableComponent<TrackLayoutProps>;

TrackLayout.displayName = LayoutDisplayName.TrackLayout;
TrackLayout.isTier2Embeddable = true;
TrackLayout.inputEmbedAdapter = trackLayoutInputEmbedAdapter;
TrackLayout.createInputEmbedProps = createTrackLayoutInput;
