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
