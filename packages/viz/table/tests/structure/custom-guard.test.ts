import { describe, expect, it } from 'vitest';
import { literal, strictObject, string } from 'zod';

import type { TableStructureDescriptor } from '../../src';
import { defineTableStructure, TableCellLocation, TableCellRole, TableRowKind } from '../../src';
import { resolveTableStructure } from '../../src/pipeline/structure';

const validDescriptor = (): TableStructureDescriptor => ({
  rows: [{ id: 'row.0', kind: TableRowKind.Body }],
  columns: [{ id: 'column.0' }],
  cells: [
    {
      id: 'cell.0',
      row: 0,
      column: 0,
      payload: { kind: 'value', value: 'ok' },
      location: TableCellLocation.Body,
      roles: [TableCellRole.Data],
      source: { kind: 'generated', structureKind: 'extension' },
    },
  ],
});

const definitionOf = (kind: string, descriptor: TableStructureDescriptor) =>
  defineTableStructure({
    kind,
    schema: strictObject({ kind: literal(kind) }),
    build: () =>
      kind === 'extension'
        ? descriptor
        : {
            ...descriptor,
            cells: descriptor.cells.map(cell =>
              cell.source?.kind === 'generated' && cell.source.structureKind === 'extension'
                ? { ...cell, source: { ...cell.source, structureKind: kind } }
                : cell,
            ),
          },
  });

const normalizeCustom = (
  kind: string,
  descriptor: TableStructureDescriptor,
  options: Parameters<typeof resolveTableStructure>[1] = {},
) => resolveTableStructure({ kind }, { ...options, structureDefinitions: [definitionOf(kind, descriptor)] });

const illegalSourceCases: Array<
  readonly [string, TableStructureDescriptor, Parameters<typeof resolveTableStructure>[1], RegExp]
> = [
  [
    'manual-source',
    {
      ...validDescriptor(),
      cells: [{ ...validDescriptor().cells[0], source: { kind: 'manual', row: 0, column: 0 } }],
    },
    {},
    /manual source outside manual/i,
  ],
  [
    'field-header-source',
    {
      ...validDescriptor(),
      rows: [{ id: 'row.header', kind: TableRowKind.ColumnHeader }],
      cells: [
        {
          ...validDescriptor().cells[0],
          location: TableCellLocation.ColumnHeader,
          roles: [TableCellRole.ColumnHeader],
          source: { kind: 'field', reference: 'sales', sourceIndex: 0, field: 'value' },
        },
      ],
    },
    { data: { reference: 'sales' }, datasets: { sales: [{ value: 1 }] } },
    /field source must be a body/i,
  ],
  [
    'generated-source',
    {
      ...validDescriptor(),
      cells: [
        {
          ...validDescriptor().cells[0],
          source: { kind: 'generated', structureKind: 'another-structure' },
        },
      ],
    },
    {},
    /generated source must match/i,
  ],
];

describe('自定义 Table 结构运行时防护', () => {
  it.each([
    [
      'duplicate-row',
      {
        ...validDescriptor(),
        rows: [
          { id: 'same', kind: TableRowKind.Body },
          { id: 'same', kind: TableRowKind.Body },
        ],
      },
      /duplicate row/i,
    ],
    [
      'duplicate-column',
      {
        ...validDescriptor(),
        columns: [{ id: 'same' }, { id: 'same' }],
      },
      /duplicate column/i,
    ],
    [
      'duplicate-cell',
      {
        ...validDescriptor(),
        columns: [{ id: 'column.0' }, { id: 'column.1' }],
        cells: [
          { ...validDescriptor().cells[0], id: 'same' },
          { ...validDescriptor().cells[0], id: 'same', column: 1 },
        ],
      },
      /duplicate cell/i,
    ],
  ] as const)('拒绝 %s 所属模块身份冲突', (kind, descriptor, message) => {
    expect(() => normalizeCustom(kind, descriptor)).toThrow(message);
  });

  it('拒绝与包含行类型不一致的位置和角色', () => {
    const descriptor: TableStructureDescriptor = {
      ...validDescriptor(),
      rows: [{ id: 'row.header', kind: TableRowKind.ColumnHeader }],
      cells: [
        {
          ...validDescriptor().cells[0],
          location: TableCellLocation.Body,
          roles: [TableCellRole.Data],
          source: { kind: 'generated', structureKind: 'semantic-mismatch' },
        },
      ],
    };

    expect(() => normalizeCustom('semantic-mismatch', descriptor)).toThrow(/location\/roles/i);
  });

  it.each(illegalSourceCases)('拒绝非法的 %s 矩阵', (kind, descriptor, options, message) => {
    expect(() => normalizeCustom(kind, descriptor, options)).toThrow(message);
  });

  it('直接将定义字段转换结果传递给构建', () => {
    let observed: unknown;
    const schema = strictObject({
      kind: literal('transformed-option'),
      option: string().transform(value => value.toUpperCase()),
    });
    const definition = defineTableStructure({
      kind: 'transformed-option',
      schema,
      build: operation => {
        observed = operation.option;
        return {
          ...validDescriptor(),
          cells: [
            {
              ...validDescriptor().cells[0],
              source: { kind: 'generated', structureKind: 'transformed-option' },
            },
          ],
        };
      },
    });

    expect(
      resolveTableStructure({ kind: 'transformed-option', option: 'input' }, { structureDefinitions: [definition] })
        .cells[0].source,
    ).toEqual({ kind: 'generated', structureKind: 'transformed-option' });
    expect(observed).toBe('INPUT');
  });

  it('保留提供者输出的规范语义结构', () => {
    const payload = { kind: 'value' as const, value: 'before' };
    const source = { kind: 'generated' as const, structureKind: 'extension' };
    const descriptor = {
      rows: [{ id: 'row.0', kind: TableRowKind.Body }],
      columns: [{ id: 'column.0' }],
      cells: [
        {
          id: 'cell.0',
          row: 0,
          column: 0,
          payload,
          location: TableCellLocation.Body,
          roles: [TableCellRole.Data],
          source,
        },
      ],
    };
    const model = normalizeCustom('extension', descriptor);

    expect(model.rows[0].id).toBe('row.0');
    expect(model.cells[0].payload).toEqual({ kind: 'value', value: 'before' });
    expect(model.cells[0].source).toEqual({ kind: 'generated', structureKind: 'extension' });
  });

  it.each([
    ['negative-padding', { right: -1 }],
    ['non-finite-padding', { left: Number.NaN }],
  ] as const)('拒绝自定义结构返回的非法单元格内边距 %s', (_label, padding) => {
    const base = validDescriptor();
    const invalidPaddingDescriptor: TableStructureDescriptor = {
      ...base,
      cells: [{ ...base.cells[0], layout: { padding } }],
    };

    expect(() => normalizeCustom('extension', invalidPaddingDescriptor)).toThrow(/padding/i);
  });
});
