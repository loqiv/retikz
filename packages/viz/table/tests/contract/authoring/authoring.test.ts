import { describe, expect, it } from 'vitest';

import type { DetailTableOptions, ManualTableOptions } from '../../../src';
import { createDetailTableIR, createManualTableIR, TABLE_NAMESPACE, TableType, TableSchema } from '../../../src';

describe('Table 简单编写', () => {
  it('标准化详细字符串头部并保持头部为 false', () => {
    const input: DetailTableOptions = {
      id: 'sales',
      dataReference: 'sales-data',
      model: [{ name: 'score', type: 'continuous' }],
      header: false,
      columns: [
        { id: 'name', field: 'name', header: 'Name' },
        { id: 'score', field: 'score', header: { kind: 'value', value: 100 } },
      ],
      layout: { columnSize: { kind: 'fixed', value: 96 } },
      meta: { source: 'fixture' },
    };

    expect(createDetailTableIR(input)).toEqual({
      namespace: TABLE_NAMESPACE,
      type: TableType.Table,
      id: 'sales',
      data: {
        reference: 'sales-data',
        model: [{ name: 'score', type: 'continuous' }],
      },
      structure: {
        kind: 'detail',
        header: false,
        columns: [
          { id: 'name', field: 'name', header: { kind: 'value', value: 'Name' } },
          { id: 'score', field: 'score', header: { kind: 'value', value: 100 } },
        ],
      },
      layout: { columnSize: { kind: 'fixed', value: 96 } },
      meta: { source: 'fixture' },
    });
  });

  it('返回分离的 JSON 安全规格，而不修改详细输入', () => {
    const columns: DetailTableOptions['columns'] = [{ id: 'name', field: 'name', header: 'Name' }];
    const model: NonNullable<DetailTableOptions['model']> = [{ name: 'name' }];
    const input: DetailTableOptions = { dataReference: 'people', columns, model };
    const before = structuredClone(input);
    const spec = createDetailTableIR(input);

    expect(input).toEqual(before);
    expect(spec.structure.kind).toBe('detail');
    expect(spec.structure.columns).not.toBe(columns);
    expect(JSON.parse(JSON.stringify(spec))).toEqual(spec);
    expect(TableSchema.parse(spec)).toEqual(spec);
  });

  it('保留详细格式化程序、规则、编码和 Source 默认值', () => {
    const formatter = { name: 'number', options: { maximumFractionDigits: 1 } };
    const rules: NonNullable<DetailTableOptions['rules']> = [
      {
        selector: { fields: ['score'] },
        style: {
          content: {
            defaults: { style: { color: '#b91c1c' } },
          },
        },
      },
    ];
    const encodings: NonNullable<DetailTableOptions['encodings']> = [
      {
        id: 'score-color',
        selector: { fields: ['score'] },
        channel: 'backgroundFill',
        scale: { name: 'ordinal-color' },
        legend: false,
      },
    ];
    const defaultTable = {
      defaultCellStyle: { body: { content: { defaults: { style: { color: '#27272a' } } } } },
    } as const;
    const input: DetailTableOptions = {
      dataReference: 'scores',
      columns: [{ id: 'score', field: 'score', formatter }],
      rules,
      encodings,
      defaultTable,
    };
    const spec = createDetailTableIR(input);

    expect(spec).toMatchObject({
      structure: { columns: [{ id: 'score', field: 'score', formatter }] },
      rules,
      encodings,
      defaultTable,
    });
  });

  it('组装行优先手动结构而不修改其输入', () => {
    const rows: ManualTableOptions['rows'] = [
      ['Name', 'Score'],
      ['Ada', { id: 'score', value: 98, location: 'body', roles: ['data'] }],
    ];
    const rowKinds: NonNullable<ManualTableOptions['rowKinds']> = ['columnHeader', 'body'];
    const input: ManualTableOptions = {
      id: 'scores',
      rows,
      rowKinds,
    };
    const before = structuredClone(input);
    const spec = createManualTableIR(input);

    expect(spec).toEqual({
      namespace: TABLE_NAMESPACE,
      type: TableType.Table,
      id: 'scores',
      structure: { kind: 'manual', rows, rowKinds },
    });
    expect(input).toEqual(before);
    expect(spec.structure.kind).toBe('manual');
    expect('data' in spec).toBe(false);
    expect(JSON.parse(JSON.stringify(spec))).toEqual(spec);
    expect(TableSchema.parse(spec)).toEqual(spec);
  });

  it('保留手动格式化程序、规则、编码和 Source 默认值', () => {
    const rows: ManualTableOptions['rows'] = [
      [{ value: 98, formatter: { name: 'number', options: { maximumFractionDigits: 0 } } }],
    ];
    const rules: NonNullable<ManualTableOptions['rules']> = [
      { selector: { cellIds: ['cell.r0.c0'] }, style: { background: { fill: '#fef2f2' } } },
    ];
    const encodings: NonNullable<ManualTableOptions['encodings']> = [
      {
        id: 'score-color',
        selector: { locations: ['body'] },
        channel: 'backgroundFill',
        scale: { name: 'ordinal-color' },
        legend: false,
      },
    ];
    const defaultTable = { defaultCellStyle: { body: { background: { fill: '#18181b' } } } } as const;
    const input: ManualTableOptions = {
      rows,
      rules,
      encodings,
      defaultTable,
    };
    const spec = createManualTableIR(input);

    expect(spec).toMatchObject({
      structure: { rows },
      rules,
      encodings,
      defaultTable,
    });
  });

  it('验证 Table schema 边界处的外部详细信息和手动记录', () => {
    expect(() => TableSchema.parse(createDetailTableIR({ dataReference: '', columns: [] }))).toThrow();
    expect(() => TableSchema.parse(createManualTableIR({ rows: [] }))).toThrow();
    expect(() =>
      TableSchema.parse(
        createManualTableIR({
          rows: [['A']],
          rowKinds: ['body', 'body'],
        }),
      ),
    ).toThrow(/rowKinds/i);
  });
});
