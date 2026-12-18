import type { ReactInputEmbedContext } from '@retikz/react';
import { mapReactItemKey } from '@retikz/react';
import type { InputStack } from '@retikz/standard-vanilla/collection';
import { stackInputEmbedAdapter } from '@retikz/standard-vanilla/collection';
import type { FC } from 'react';

import { StandardDisplayName } from '../../display-name';
import type { StandardEmbeddableComponent } from '../../embeddable-component';
import type { LinearCollectionProps } from '../cell';
import { createLinearCellsInput } from '../cell';
import { StackItem } from './StackItem';

/**
 * 栈容器 `Stack` 的组件属性，用于配置栈底到栈顶的堆叠方向、三边开放边框、单元格默认样式及元素来源
 * @description 内容来源在 `data`、`items`、`skeleton` 与由 `StackItem` 组成的 `children` 四者间互斥；四者全部省略时生成空栈，且 `dataExpand` 仅在使用 `data` 入口时生效
 */
export type StackProps = LinearCollectionProps<InputStack>;

/** 将 `Stack` 组件属性转换为 Vanilla `InputStack`（透传 `skeleton`/`data`，或收集 `items`/`StackItem` 子节点）；存在非法子节点或单元格图形数不为 1 时抛出 `AuthoringInvalid` 错误 */
const createStackInput = (props: Readonly<Record<string, unknown>>, context: ReactInputEmbedContext) => {
  const { data, items, children, skeleton, dataExpand, ...input } = mapReactItemKey(props as StackProps);
  if (skeleton !== undefined) return { ...input, skeleton } satisfies InputStack;
  if (data !== undefined)
    return { ...input, data, ...(dataExpand === undefined ? {} : { dataExpand }) } satisfies InputStack;

  const collected = createLinearCellsInput(items, children, StackItem, 'Stack', context);
  const result: InputStack = {
    ...input,
    items: collected.cells,
  };

  return result;
};

const StackComponent: FC<StackProps> = () => null;

/**
 * 绘制按栈底到栈顶顺序堆叠的栈结构容器，支持通过 `items`、`data`、`skeleton` 属性或直属 `StackItem` 子组件声明栈元素
 * @description 使用 JSX 子节点入口时，直属子节点仅接受 `StackItem`（允许通过 `Fragment` 分组），最后一项位于开放栈顶端
 */
export const Stack = StackComponent as StandardEmbeddableComponent<StackProps>;
Stack.displayName = StandardDisplayName.Stack;
Stack.isTier2Embeddable = true;
Stack.inputEmbedAdapter = stackInputEmbedAdapter;
Stack.createInputEmbedProps = createStackInput;
