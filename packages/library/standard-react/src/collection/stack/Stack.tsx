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

/**
 * 将 `Stack` 组件属性转换为 Vanilla `InputStack` 输入，透传 `skeleton` 与 `data` 入口，或收集 `items` 与 `StackItem` 子节点中的单元格内容
 * @param props 由 React 收集器提取的原始组件属性对象
 * @param context React 嵌入转换上下文
 * @returns 可交给 `stackInputEmbedAdapter` 下沉的 `InputStack` 输入对象
 * @throws {RetikzStandardError} JSX 中存在非 `StackItem` 子节点，或某个单元格未生成恰好一个图形节点时抛出 `RetikzStandardErrorCode.AuthoringInvalid`
 */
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
