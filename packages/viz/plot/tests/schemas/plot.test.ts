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

  it('按绑定内置坐标系严格校验 mark projectionOptions，同时放行自定义坐标系', () => {
    // 1. cartesian2D / cartesian1D 拒绝任意 projectionOptions
    const cartPath = PlotSchema.safeParse({
      ...baseLine,
      marks: [{ ...baseLine.marks[0], properties: { projectionOptions: { interpolation: 'polar' } } }],
    });
    expect(cartPath.success).toBe(false);
    if (!cartPath.success) {
      expect(cartPath.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: ['marks', 0, 'properties', 'projectionOptions'],
            message: expect.stringMatching(/not supported under "cartesian2D"/),
          }),
        ]),
      );
    }

    // 2. polar2D 接受合法 cell/segment 选项，拒绝非法值与未知字段
    expect(
      PlotSchema.safeParse({
        ...baseLine,
        coordinate: { type: 'polar2D', x: 'xMonth', y: 'yRevenue' },
        marks: [
          {
            type: 'interval',
            encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
            properties: { projectionOptions: { padAngle: 4, pull: 8, interpolation: 'polar' } },
          },
          {
            type: 'path',
            encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
            properties: { projectionOptions: { interpolation: 'chord' } },
          },
        ],
      }).success,
    ).toBe(true);

    const badPolarInterval = PlotSchema.safeParse({
      ...baseLine,
      coordinate: { type: 'polar2D', x: 'xMonth', y: 'yRevenue' },
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
          properties: { projectionOptions: { unknownOption: 1 } },
        },
      ],
    });
    expect(badPolarInterval.success).toBe(false);
    if (!badPolarInterval.success) {
      expect(badPolarInterval.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: ['marks', 0, 'properties', 'projectionOptions'],
            message: expect.stringMatching(/invalid cell projection options for "polar2D"/),
          }),
        ]),
      );
    }

    // 3. polar1D 接受 link 的合法 segment 选项，拒绝非法字段及 interval cell 选项
    expect(
      PlotSchema.safeParse({
        ...baseLine,
        coordinate: { type: 'polar1D', x: 'xMonth' },
        marks: [
          {
            type: 'link',
            encodings: { from: { x: { field: 'a' } }, to: { x: { field: 'b' } } },
            properties: { projectionOptions: { interpolation: 'polar' } },
          },
        ],
      }).success,
    ).toBe(true);

    const badPolar1DInterval = PlotSchema.safeParse({
      ...baseLine,
      coordinate: { type: 'polar1D', x: 'xMonth' },
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
          properties: { projectionOptions: { padAngle: 2 } },
        },
      ],
    });
    expect(badPolar1DInterval.success).toBe(false);

    // 4. 多视图按各 mark 绑定的 view 分别校验
    const badMultiView = PlotSchema.safeParse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'sales' },
      scales: baseLine.scales,
      view: {
        defaultView: 'cart',
        views: [
          { id: 'cart', coordinate: { type: 'cartesian2D', x: 'xMonth', y: 'yRevenue' } },
          { id: 'polar', coordinate: { type: 'polar2D', x: 'xMonth', y: 'yRevenue' } },
        ],
      },
      marks: [
        {
          type: 'path',
          coordinateView: 'polar',
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
          properties: { projectionOptions: { interpolation: 'chord' } },
        },
        {
          type: 'path',
          coordinateView: 'cart',
          encodings: { position: { x: { field: 'month' }, y: { field: 'revenue' } } },
          properties: { projectionOptions: { interpolation: 'chord' } },
        },
      ],
    });
    expect(badMultiView.success).toBe(false);
    if (!badMultiView.success) {
      expect(badMultiView.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            path: ['marks', 1, 'properties', 'projectionOptions'],
            message: expect.stringMatching(/not supported under "cartesian2D"/),
          }),
        ]),
      );
    }

    // 5. 自定义坐标系继续放行开放 projectionOptions（留待编译期由运行时 CoordinateDefinition 校验）
    expect(
      PlotSchema.safeParse({
        ...baseLine,
        coordinate: { type: 'custom-geo', projection: 'mercator' },
        marks: [{ ...baseLine.marks[0], properties: { projectionOptions: { geodesic: true } } }],
      }).success,
    ).toBe(true);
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
