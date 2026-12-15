import type { ValueOf } from '@retikz/foundation';

/** 用于调试工具展示的 React 组件显示名常量 */
export const TableDisplayName = {
  /** 明细表格组件显示名 */
  DetailTable: 'RetikzTableDetailTable',
  /** 明细表格列标记组件显示名 */
  DetailColumn: 'RetikzTableDetailColumn',
  /** 手工表格组件显示名 */
  ManualTable: 'RetikzTableManualTable',
  /** 手工表格行标记组件显示名 */
  Row: 'RetikzTableRow',
  /** 手工表格单元格标记组件显示名 */
  Cell: 'RetikzTableCell',
  /** 通用表格组件显示名 */
  Table: 'RetikzTableTable',
  /** 内部表格嵌入桥接组件显示名 */
  TableRuntimeEmbed: 'RetikzTableTableRuntimeEmbed',
} as const;

/** Table React 组件显示名称取值 */
export type TableDisplayName = ValueOf<typeof TableDisplayName>;
