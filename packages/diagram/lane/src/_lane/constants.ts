import type { ValueOf } from '@retikz/foundation';

/** Lane 复合元素的稳定命名空间 */
export const LANE_NAMESPACE = 'lane' as const;

/** Lane 内置复合元素类型标识 */
export const LaneType = {
  /** 分支图 */
  Branch: 'branch',
} as const;

/** Lane 内置复合元素类型标识联合类型 */
export type LaneType = ValueOf<typeof LaneType>;
