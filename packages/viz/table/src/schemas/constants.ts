import type { ValueOf } from '@retikz/foundation';

/** 表格组合节点的命名空间 */
export const TABLE_NAMESPACE = 'table' as const;

/** 表格组合节点类型关键字枚举 */
export const TableType = {
  /** 顶层表格规格节点 */
  Table: 'table',
} as const;

/** 表格组合节点类型 */
export type TableType = ValueOf<typeof TableType>;
