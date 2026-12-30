import type { CanonicalSpacingScale } from '@retikz/core';
import { resolveBoxSpacing, safeThrownDetail } from '@retikz/core';

import type { SemanticTableModel, TableStructureDescriptor } from '../../contract';
import { TableStructureDescriptorSchema } from '../../contract/structure';
import { RetikzTableError } from '../../error';
import { resolveTableStructureRegistry, requireTableStructureDefinition } from '../../providers/structure';
import type { IRManualTableStructure, IRTableStructureOperation } from '../../schemas';
import {
  TableCellFitPolicy,
  TableCellOverflowPolicy,
  TableHorizontalAlignment,
  TableStructureKind,
  TableVerticalAlignment,
} from '../../schemas';
import { assertTableStructureDescriptor } from './assert';
import { createTableStructureContext } from './context';
import type { TableStructureResolveOptions } from './types';

const createSemanticTableModel = (
  descriptor: TableStructureDescriptor,
  defaultCellLayout: TableStructureResolveOptions['defaultCellLayout'],
  spacing?: CanonicalSpacingScale,
): SemanticTableModel => ({
  rows: descriptor.rows.map((row, index) => ({ ...row, index })),
  columns: descriptor.columns.map((column, index) => ({ ...column, index })),
  cells: descriptor.cells.map(cell => ({
    ...(cell.id === undefined ? {} : { id: cell.id }),
    ...(descriptor.rows[cell.row].id === undefined ? {} : { rowId: descriptor.rows[cell.row].id }),
    ...(descriptor.columns[cell.column].id === undefined ? {} : { columnId: descriptor.columns[cell.column].id }),
    rowIndex: cell.row,
    columnIndex: cell.column,
    location: cell.location,
    roles: cell.roles,
    payload: cell.payload,
    span: {
      rows: cell.span?.rows ?? 1,
      columns: cell.span?.columns ?? 1,
    },
    layout: {
      padding: resolveBoxSpacing(
        cell.layout?.padding ?? defaultCellLayout?.[cell.location]?.padding ?? undefined,
        0,
        spacing,
      ),
      horizontalAlign: cell.layout?.horizontalAlign ?? TableHorizontalAlignment.Center,
      verticalAlign: cell.layout?.verticalAlign ?? TableVerticalAlignment.Center,
      wrap: cell.layout?.wrap ?? false,
      fit: cell.layout?.fit ?? TableCellFitPolicy.None,
      overflow: cell.layout?.overflow ?? TableCellOverflowPolicy.Visible,
      ...(cell.layout?.borders === undefined ? {} : { borders: cell.layout.borders }),
    },
    ...(cell.source === undefined ? {} : { source: cell.source }),
  })),
});

/** 通过结构注册表解析表格结构操作并输出补全默认值的规范语义表格模型；结构未注册、操作或描述符校验失败或构建抛错时抛出错误 */
export const resolveTableStructure = (
  operation: IRTableStructureOperation,
  options: TableStructureResolveOptions = {},
): SemanticTableModel => {
  const kind = operation.kind;
  const prefix = `table: structure "${kind}"`;

  try {
    const registry = resolveTableStructureRegistry(options.structureDefinitions);
    const definition = requireTableStructureDefinition(operation.kind, registry);
    const isBuiltin = operation.kind === TableStructureKind.Manual || operation.kind === TableStructureKind.Detail;
    const preciseOperation =
      isBuiltin && options.skipBuiltinSchemaValidation === true
        ? operation
        : (definition.schema.parse(operation) as IRTableStructureOperation);
    const context = createTableStructureContext(options.data, options.datasets ?? {}, options.preparedData);
    const rawDescriptor = definition.build(preciseOperation as never, context);
    const descriptor = isBuiltin
      ? rawDescriptor
      : (TableStructureDescriptorSchema.parse(rawDescriptor) as TableStructureDescriptor);
    const manualRows =
      operation.kind === TableStructureKind.Manual ? (operation as IRManualTableStructure).rows : undefined;
    assertTableStructureDescriptor(
      descriptor,
      {
        kind: preciseOperation.kind,
        ...(manualRows === undefined ? {} : { manualRows }),
      },
      context.data,
    );

    return createSemanticTableModel(descriptor, options.defaultCellLayout, options.spacing);
  } catch (error) {
    throw new RetikzTableError(`${prefix}: ${safeThrownDetail(error)}`, { cause: error });
  }
};
