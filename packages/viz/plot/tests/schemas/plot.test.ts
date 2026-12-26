import { describe, expect, it } from 'vitest';
import { toJSONSchema } from 'zod';

import { PlotDataExecutionSchema, PlotSchema } from '../../src/schemas';

const baseLine = {
  namespace: 'plot',
  type: 'plot',
  data: { reference: 'sales' },
  scales: [
    { type: 'linear', name: 'xMonth' },
    { type: 'linear', name: 'yRevenue', nice: true },
  ],
  coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' },
  marks: [
    {
      contributeToDomain: true,
      type: 'path',
      encodings: { order: 'month', position: { x: { field: 'month' }, y: { field: 'revenue' } } },
    },
  ],
};

describe('PlotSchema 契约', () => {
  it('拒绝重复比例尺名称并定位到后者 name 路径', () => {
    const result = PlotSchema.safeParse({
      ...baseLine,
      scales: [
        { type: 'linear', name: 'shared' },
        { type: 'band', name: 'shared' },
      ],
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: ['scales', 1, 'name'] })]),
      );
    }
  });

  it('可导出 JSON Schema 且保留字段 description', () => {
    const jsonSchema = toJSONSchema(PlotSchema, { unrepresentable: 'any' });

    expect(jsonSchema).toMatchObject({ anyOf: [{ type: 'object' }, { type: 'object' }] });
    expect(JSON.parse(JSON.stringify(jsonSchema))).toEqual(jsonSchema);
    expect(JSON.stringify(jsonSchema)).toContain('"description"');
  });
});

describe('PlotDataExecutionSchema 契约', () => {
  it.each([
    {},
    { mode: 'hybrid', external: 'sql' },
    { root: { mode: 'hybrid', external: 'sql' }, marks: { mode: 'builtin' } },
    { root: {}, marks: {} },
  ])('保留统一或独立作用域的稀疏配置 %j', input => {
    expect(PlotDataExecutionSchema.parse(input)).toEqual(input);
  });

  it.each([{ root: {} }, { marks: {} }, { root: {}, marks: {}, mode: 'builtin' }, { root: { marks: {} }, marks: {} }])(
    '拒绝不完整或混合作用域配置 %j',
    input => {
      expect(PlotDataExecutionSchema.safeParse(input).success).toBe(false);
    },
  );
});
