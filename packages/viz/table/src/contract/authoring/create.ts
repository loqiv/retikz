import type { IRDetailTable, IRManualTable, IRTableDetailColumn } from '../../schemas';
import { TABLE_NAMESPACE, TableCellPayloadKind, TableStructureKind, TableType } from '../../schemas';
import type { DetailTableOptions, ManualTableOptions } from './types';

/**
 * 根据明细表格配置构造独立的明细表格 IR
 * @param options 明细表格构造选项，包含外部数据引用与列定义
 * @returns 深拷贝后的独立明细表格 IR
 */
export const createDetailTableIR = (options: DetailTableOptions): IRDetailTable => {
  const { dataReference, model, columns, header, ...root } = options;
  return {
    namespace: TABLE_NAMESPACE,
    type: TableType.Table,
    ...root,
    data: {
      reference: dataReference,
      ...(model === undefined ? {} : { model }),
    },
    structure: {
      kind: TableStructureKind.Detail,
      columns: columns.map((column): IRTableDetailColumn => {
        const { header: columnHeader, ...fields } = column;
        if (columnHeader === undefined) return fields;

        return {
          ...fields,
          header:
            typeof columnHeader === 'string' ? { kind: TableCellPayloadKind.Value, value: columnHeader } : columnHeader,
        };
      }),
      ...(header === undefined ? {} : { header }),
    },
  };
};

/**
 * 根据手工表格配置构造独立的手工表格 IR
 * @param options 手工表格构造选项，包含二维单元格矩阵与可选行类型
 * @returns 深拷贝后的独立手工表格 IR
 */
export const createManualTableIR = (options: ManualTableOptions): IRManualTable => {
  const { rows, rowKinds, ...root } = options;
  return {
    namespace: TABLE_NAMESPACE,
    type: TableType.Table,
    ...root,
    structure: {
      kind: TableStructureKind.Manual,
      rows,
      ...(rowKinds === undefined ? {} : { rowKinds }),
    },
  };
};
