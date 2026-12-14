import type { ReactInputEmbedContext } from '@retikz/react';
import { mapReactItemKey } from '@retikz/react';
import type { InputQueue } from '@retikz/standard-vanilla/collection';
import { queueInputEmbedAdapter } from '@retikz/standard-vanilla/collection';
import type { FC } from 'react';

import { StandardDisplayName } from '../../display-name';
import type { StandardEmbeddableComponent } from '../../embeddable-component';
import type { LinearCollectionProps } from '../cell';
import { createLinearCellsInput } from '../cell';
import { QueueItem } from './QueueItem';

/**
 * 队列容器 `Queue` 的组件属性，用于配置队首到队尾的排布方向、两端开放边框、单元格默认样式及元素来源
 * @description 内容来源在 `data`、`items`、`skeleton` 与由 `QueueItem` 组成的 `children` 四者间互斥；四者全部省略时生成空队列，且 `dataExpand` 仅在使用 `data` 入口时生效
 */
export type QueueProps = LinearCollectionProps<InputQueue>;

/**
 * 将 `Queue` 组件属性转换为 Vanilla `InputQueue` 输入，透传 `skeleton` 与 `data` 入口，或收集 `items` 与 `QueueItem` 子节点中的单元格内容
 * @param props 由 React 收集器提取的原始组件属性对象
 * @param context React 嵌入转换上下文
 * @returns 可交给 `queueInputEmbedAdapter` 下沉的 `InputQueue` 输入对象
 * @throws {RetikzStandardError} JSX 中存在非 `QueueItem` 子节点，或某个单元格未生成恰好一个图形节点时抛出 `RetikzStandardErrorCode.AuthoringInvalid`
 */
const createQueueInput = (props: Readonly<Record<string, unknown>>, context: ReactInputEmbedContext) => {
  const { data, items, children, skeleton, dataExpand, ...input } = mapReactItemKey(props as QueueProps);
  if (skeleton !== undefined) return { ...input, skeleton } satisfies InputQueue;
  if (data !== undefined)
    return { ...input, data, ...(dataExpand === undefined ? {} : { dataExpand }) } satisfies InputQueue;

  const collected = createLinearCellsInput(items, children, QueueItem, 'Queue', context);
  const result: InputQueue = {
    ...input,
    items: collected.cells,
  };

  return result;
};

const QueueComponent: FC<QueueProps> = () => null;

/**
 * 绘制按队首到队尾顺序排列的队列结构容器，支持通过 `items`、`data`、`skeleton` 属性或直属 `QueueItem` 子组件声明队列元素
 * @description 使用 JSX 子节点入口时，直属子节点仅接受 `QueueItem`（允许通过 `Fragment` 分组）
 */
export const Queue = QueueComponent as StandardEmbeddableComponent<QueueProps>;
Queue.displayName = StandardDisplayName.Queue;
Queue.isTier2Embeddable = true;
Queue.inputEmbedAdapter = queueInputEmbedAdapter;
Queue.createInputEmbedProps = createQueueInput;
