import type { ReactInputEmbedContext, ReactItemKeyProps } from '@retikz/react';
import { convertReactToInputScene } from '@retikz/react';
import { RetikzStandardError, RetikzStandardErrorCode } from '@retikz/standard';
import type { InputCell } from '@retikz/standard-vanilla/collection';
import type { IRCell, IRArrayCell } from '@retikz/standard/collection';
import type { FC, ReactElement, ReactNode } from 'react';
import { isValidElement } from 'react';

import { visitReactChildren } from '../react-children';

type CellLayoutSource = IRArrayCell['layout'];

type CellWithLayout<TLayout extends CellLayoutSource> = Omit<IRCell, 'layout'> & { layout?: TLayout };

/**
 * 集合属性入口（如 `items`、`entries`）使用的单个单元格配置，接受纯文本内容以及单元格级样式与布局覆盖
 * @description 需要在单元格内嵌入图形或嵌套组件时，改用对应集合的单元格标记组件并通过 `children` 传入
 * @template TLayout 单元格允许的布局覆盖类型，默认沿用 `IRCell['layout']`
 */
export type CollectionCellItem<TLayout extends CellLayoutSource = IRCell['layout']> = Omit<
  CellWithLayout<TLayout>,
  'content'
> & {
  /** 单元格内显示的纯文本内容，省略时生成空单元格 */
  content?: string;
};

/**
 * 线性集合组件（`Array`、`Queue`、`Stack`）共用的属性配置类型
 * @description 支持通过 `items`、`children` 标记组件、`data` 或 `skeleton` 声明单元格内容，并将底层 `key` 统一映射为 `itemKey`
 * @template TInput 对应的 Vanilla 线性集合输入类型
 * @template TLayout 单元格允许的布局覆盖类型，默认沿用 `IRCell['layout']`
 */
export type LinearCollectionProps<TInput, TLayout extends CellLayoutSource = IRCell['layout']> = TInput extends {
  items: Array<unknown>;
}
  ? Omit<TInput, 'items' | 'key'> &
      ReactItemKeyProps &
      (
        | {
            /** 按顺序声明的单元格内容数组，与 `children`、`data`、`skeleton` 互斥 */
            items: Array<string | CollectionCellItem<TLayout>>;
            children?: never;
          }
        | {
            items?: never;
            /** 由对应集合单元格标记组件构成的 JSX 子节点，与 `items`、`data`、`skeleton` 互斥 */
            children?: ReactNode;
          }
      )
  : Omit<TInput, 'key'> & ReactItemKeyProps & { children?: never };

/**
 * 集合单元格标记组件共用的属性类型，支持通过 `text` 传入纯文本或通过 `children` 传入单个可绘制图形
 * @description `text` 与 `children` 互斥；两者同时省略时生成空单元格
 * @template TLayout 单元格允许的布局覆盖类型，默认沿用 `IRCell['layout']`
 */
export type CellMarkerProps<TLayout extends CellLayoutSource = IRCell['layout']> = Omit<
  CellWithLayout<TLayout>,
  'content'
> &
  (
    | {
        /** 单元格内显示的纯文本内容，与 `children` 互斥 */
        text?: string;
        children?: never;
      }
    | {
        text?: never;
        /** 恰好产生一个可绘制图形的 JSX 子节点，与 `text` 互斥 */
        children: ReactNode;
      }
  );

/** 从属性入口或 JSX 标记组件收集得到的中间单元格对象，保留待转换的纯文本或单个绘制子节点 */
export type DrawableCell<TLayout extends CellLayoutSource = IRCell['layout']> = Omit<
  CellWithLayout<TLayout>,
  'content'
> & {
  /** 待转换的纯文本或单个可绘制 JSX 子节点，省略时表示空单元格 */
  content?: ReactNode;
};

/** 抛出错误码为 `AuthoringInvalid` 的集合单元格作者态非法错误 */
export const invalidCellAuthoring = (message: string): never => {
  throw new RetikzStandardError({
    code: RetikzStandardErrorCode.AuthoringInvalid,
    message,
    details: { operation: 'collectCells' },
  });
};

/** 递归展开 `Fragment`（忽略空节点与布尔值）并收集直属标记组件属性；遇到非法子节点时抛出 `AuthoringInvalid` 错误 */
export const collectCellMarkers = <T extends object>(children: ReactNode, marker: FC<T>, label: string): Array<T> => {
  const result: Array<T> = [];
  visitReactChildren(children, child => {
    if (isValidElement(child) && child.type === marker) {
      result.push((child as ReactElement<T>).props);
    } else {
      invalidCellAuthoring(`${label} accepts only its direct marker children.`);
    }
  });

  return result;
};

/** 将单元格标记组件的 `text` 或 `children` 统一映射到 `content` 字段，并保留其余样式与布局覆盖 */
export const markerCell = <TLayout extends CellLayoutSource>(
  props: CellMarkerProps<TLayout>,
): DrawableCell<TLayout> => {
  const { text, children, ...cell } = props;
  return { ...cell, content: text ?? children };
};

/** 将单个中间单元格转换为 Vanilla `InputCell`；JSX 内容未生成恰好一个图形节点时抛出 `AuthoringInvalid` 错误 */
export const convertDrawableCell = <TLayout extends CellLayoutSource>(
  cell: DrawableCell<TLayout>,
  index: number,
  context: ReactInputEmbedContext,
): InputCell<CellWithLayout<TLayout>> => {
  if (cell.content === undefined) {
    if (!('content' in cell)) return cell as InputCell<CellWithLayout<TLayout>>;
    const { content, ...empty } = cell;
    void content;
    return empty;
  }

  if (typeof cell.content === 'string') return cell as InputCell<CellWithLayout<TLayout>>;

  const collected = convertReactToInputScene(cell.content, { embedIdPrefix: `${context.id}:cell:${index}` });
  const children = collected.children;
  if (children.length !== 1) {
    return invalidCellAuthoring('Each collection cell requires exactly one authoring child.');
  }

  return { ...cell, content: children[0] };
};

/** 将中间单元格列表转换为 Vanilla `InputCell` 列表（空单元格移除 `content`，纯文本透传，JSX 编译并校验恰好生成一个图形节点）；数量非法时抛出 `AuthoringInvalid` 错误 */
export const createCellsInput = <TLayout extends CellLayoutSource>(
  cells: Array<DrawableCell<TLayout>>,
  context: ReactInputEmbedContext,
) => ({
  cells: cells.map((cell, index) => convertDrawableCell(cell, index, context)),
});

/** 收集一维集合的单元格输入（优先读取 `items` 且保留纯字符串简写，否则从直属标记组件 `children` 收集）；遇到非法子节点或图形数不为 1 时抛出 `AuthoringInvalid` 错误 */
export const createLinearCellsInput = <TLayout extends CellLayoutSource>(
  items: Array<string | CollectionCellItem<TLayout>> | undefined,
  children: ReactNode,
  marker: FC<CellMarkerProps<TLayout>>,
  label: string,
  context: ReactInputEmbedContext,
) => {
  if (items !== undefined) {
    return {
      cells: items.map((cell, index) => (typeof cell === 'string' ? cell : convertDrawableCell(cell, index, context))),
    };
  }
  const markers = collectCellMarkers(children, marker, label);
  return {
    cells: markers.map((props, index) => convertDrawableCell(markerCell<TLayout>(props), index, context)),
  };
};
