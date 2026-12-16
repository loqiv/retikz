import type { ValueOf } from '@retikz/foundation';

/** Link 复合元素的稳定命名空间 */
export const LINK_NAMESPACE = 'link' as const;

/** Link 内置复合元素类型标识 */
export const LinkType = {
  /** 流程图 */
  Flow: 'flow',
} as const;

/** Link 内置复合元素类型标识联合类型 */
export type LinkType = ValueOf<typeof LinkType>;
