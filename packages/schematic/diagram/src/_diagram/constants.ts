import type { ValueOf } from '@retikz/foundation';

/** Diagram 复合元素的稳定命名空间 */
export const DIAGRAM_NAMESPACE = 'diagram' as const;

/** Diagram 内置复合元素类型标识 */
export const DiagramType = {
  /** 分支图 */
  Branch: 'branch',
  /** 流程图 */
  Flow: 'flow',
} as const;

/** Diagram 内置复合元素类型标识联合类型 */
export type DiagramType = ValueOf<typeof DiagramType>;
