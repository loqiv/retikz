import { resolveBoxSpacing, safeThrownDetail } from '@retikz/core';

import type { SemanticTableModel, TableStructureOutput } from '../../contract';
import { TableStructureOutputSchema } from '../../contract/structure';
import { RetikzTableError } from '../../error';
import { resolveTableStructureRegistry, requireTableStructureDefinition } from '../../providers/structure';
import type { IRManualTableStructure, IRTableStructureOperation } from '../../schemas';
import {
  TableCellFit,
  TableCellOverflow,
  TableHorizontalAlignment,
  TableStructureKind,
  TableVerticalAlignment,
} from '../../schemas';
import { assertTableStructureOutput } from './assert';
import { createTableStructureContext } from './context';
import type { TableStructureResolveOptions } from './types';

const resolveCellPadding = (input: Parameters<typeof resolveBoxSpacing>[0]): ReturnType<typeof resolveBoxSpacing> => {
  const padding = resolveBoxSpacing(input, 0);
  for (const [side, value] of [
    ['top', padding.top],
    ['right', padding.right],
    ['bottom', padding.bottom],
    ['left', padding.left],
  ] as const) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RetikzTableError(`table: Cell padding ${side} must be a finite nonnegative number`);
    }
  }
  return padding;
};

const createSemanticTableModel = (
  output: TableStructureOutput,
  defaultCellLayout: TableStructureResolveOptions['defaultCellLayout'],
): SemanticTableModel => ({
  rows: output.rows.map((row, index) => ({ ...row, index })),
  columns: output.columns.map((column, index) => ({ ...column, index })),
  cells: output.cells.map(cell => ({
    ...(cell.id === undefined ? {} : { id: cell.id }),
    ...(output.rows[cell.row].id === undefined ? {} : { rowId: output.rows[cell.row].id }),
    ...(output.columns[cell.column].id === undefined ? {} : { columnId: output.columns[cell.column].id }),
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
      padding: resolveCellPadding(cell.layout?.padding ?? defaultCellLayout?.[cell.location]?.padding ?? undefined),
      horizontalAlign: cell.layout?.horizontalAlign ?? TableHorizontalAlignment.Center,
      verticalAlign: cell.layout?.verticalAlign ?? TableVerticalAlignment.Center,
      wrap: cell.layout?.wrap ?? false,
      fit: cell.layout?.fit ?? TableCellFit.None,
      overflow: cell.layout?.overflow ?? TableCellOverflow.Visible,
      ...(cell.layout?.borders === undefined ? {} : { borders: cell.layout.borders }),
    },
    ...(cell.source === undefined ? {} : { source: cell.source }),
  })),
});

/**
 * 通过结构注册表解析表格结构操作，并输出补全默认值的规范语义表格模型
 * @param operation 内置或自定义表格结构操作
 * @param options 外部数据引用、数据集、预处理数据、区域默认内边距及自定义结构定义
 * @returns 已递归冻结的规范语义表格模型
 * @throws {RetikzTableError} 当结构未注册、操作或输出校验失败或构建过程抛错时抛出
 */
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
    const rawOutput = definition.build(preciseOperation as never, context);
    const output = isBuiltin ? rawOutput : (TableStructureOutputSchema.parse(rawOutput) as TableStructureOutput);
    const manualRows =
      operation.kind === TableStructureKind.Manual ? (operation as IRManualTableStructure).rows : undefined;
    assertTableStructureOutput(
      output,
      {
        kind: preciseOperation.kind,
        ...(manualRows === undefined ? {} : { manualRows }),
      },
      context,
    );

    return createSemanticTableModel(output, options.defaultCellLayout);
  } catch (error) {
    throw new RetikzTableError(`${prefix}: ${safeThrownDetail(error)}`, { cause: error });
  }
};
