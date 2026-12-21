import { RetikzLayoutError, RetikzLayoutErrorCode } from '@retikz/layout';
import type { ReactInputEmbedContext, ReactItemKeyProps } from '@retikz/react';
import { convertReactToInputScene } from '@retikz/react';
import type { InputChild } from '@retikz/vanilla';
import type { ComponentType, ReactElement, ReactNode } from 'react';
import { Children, Fragment, isValidElement } from 'react';

import type { LayoutItemChildSource } from './types';

/** 单趟展平 Fragment 与数组并忽略空值和布尔值，逐项调用回调避免中间数组分配 */
export const visitLayoutChildren = (childNodes: ReactNode, visit: (child: ReactNode, index: number) => void): void => {
  let index = 0;
  const visitChildren = (nodes: ReactNode): void => {
    if (nodes === null || nodes === undefined || typeof nodes === 'boolean') return;
    Children.forEach(nodes, child => {
      if (child === null || child === undefined || typeof child === 'boolean') return;
      if (isValidElement(child) && child.type === Fragment) {
        visitChildren((child as ReactElement<{ children?: ReactNode }>).props.children);
        return;
      }

      visit(child, index++);
    });
  };
  visitChildren(childNodes);
};

/** 将单个布局子项或槽位的 JSX 子树转换为恰好一个 Vanilla 输入节点；产物数量不为 1 时抛出 `RetikzLayoutError` */
export const convertSingleLayoutChild = (
  node: ReactNode,
  embedIdPrefix: string,
  message: string,
  details?: Readonly<Record<string, unknown>>,
): InputChild => {
  const input = convertReactToInputScene(node, { embedIdPrefix });
  if (input.children.length !== 1) {
    throw new RetikzLayoutError({
      code: RetikzLayoutErrorCode.AuthoringInvalid,
      message,
      details: { childCount: input.children.length, ...details },
    });
  }

  return input.children[0];
};

/** 收集并校验布局容器直属的特定子项组件数组；自动展平 `Fragment` 与数组并跳过空值/布尔值，遇到非预期子元素时抛出 `RetikzLayoutError` */
export const collectDirectLayoutItems = <TItemProps, TItem>(
  children: ReactNode,
  expectedComponent: ComponentType<TItemProps>,
  mapItem: (props: TItemProps, index: number) => TItem,
): Array<TItem> => {
  const items: Array<TItem> = [];
  visitLayoutChildren(children, (child, index) => {
    if (!isValidElement(child) || child.type !== expectedComponent) {
      throw new RetikzLayoutError({
        code: RetikzLayoutErrorCode.AuthoringInvalid,
        message: `Layout container expects ${expectedComponent.displayName} as a direct child`,
        details: { expectedComponent: expectedComponent.displayName, index },
      });
    }

    items.push(mapItem((child as ReactElement<TItemProps>).props, index));
  });

  return items;
};

/** 收集单子项布局容器（Flex / Grid / Overlay）的直属子项，并将每个子项的 `ir` 或 JSX 子树解析为唯一 `InputChild` 后交给调用方组装 */
export const collectSingleChildLayoutItems = <TItemProps extends LayoutItemChildSource & ReactItemKeyProps, TItem>(
  children: ReactNode,
  expectedComponent: ComponentType<TItemProps>,
  context: ReactInputEmbedContext,
  createItem: (props: TItemProps, child: InputChild) => TItem,
): Array<TItem> =>
  collectDirectLayoutItems(children, expectedComponent, (props, index) => {
    const childInput =
      props.ir !== undefined
        ? props.ir
        : convertSingleLayoutChild(
            props.children,
            `${context.id}:items:${index}`,
            'Layout item must contain exactly one authoring child',
          );
    return createItem(props, childInput);
  });
