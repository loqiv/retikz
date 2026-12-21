import type { ValueOf } from '@retikz/foundation';

/** Standard Collection 家族复合组件在 Core 中注册使用的类型标识 */
export const StandardCollectionType = {
  /** 线性数组集合展示 */
  Array: 'array',
  /** 串并联链式集合展示 */
  Chain: 'chain',
  /** 键值映射集合展示 */
  Map: 'map',
  /** 二维矩阵网格展示 */
  Matrix: 'matrix',
  /** 队列集合展示 */
  Queue: 'queue',
  /** 栈集合展示 */
  Stack: 'stack',
  /** 树形层级集合展示 */
  Tree: 'tree',
} as const;

/** Standard Collection 家族复合组件类型标识取值 */
export type StandardCollectionType = ValueOf<typeof StandardCollectionType>;

/** 集合主轴或生长方向的四向枚举 */
export const CollectionDirection = {
  /** 向上方向 */
  Up: 'up',
  /** 向下方向 */
  Down: 'down',
  /** 向左方向 */
  Left: 'left',
  /** 向右方向 */
  Right: 'right',
} as const;

/** 集合主轴或生长方向的四向取值 */
export type CollectionDirection = ValueOf<typeof CollectionDirection>;

/** 集合外置索引带相对于主轴的摆放位置枚举 */
export const CollectionIndexPosition = {
  /** 位于行上方或列左侧 */
  Before: 'before',
  /** 位于行下方或列右侧 */
  After: 'after',
} as const;

/** 集合外置索引带摆放位置取值 */
export type CollectionIndexPosition = ValueOf<typeof CollectionIndexPosition>;

/** 集合单元格的标识生成模式枚举 */
export const CollectionCellIdMode = {
  /** 仅使用显式声明的单元格标识 */
  Explicit: 'explicit',
  /** 将字符串项内容兼作单元格标识 */
  String: 'string',
  /** 基于父集合标识与零基下标自动派生 */
  Index: 'index',
} as const;

/** 集合单元格标识生成模式取值 */
export type CollectionCellIdMode = ValueOf<typeof CollectionCellIdMode>;
