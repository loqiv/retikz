import type { IRChild, IRNode, IRPath, IRScope, ScenePrimitive } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { createDataTransformExecutor } from '@retikz/data';
import { describe, expect, it, vi } from 'vitest';

import type { CoordinateFrame, MarkChannels, PositionScale } from '../../src/contract';
import { defineChannel } from '../../src/contract';
import { preparePlotData } from '../../src/pipeline/compile';
import { createPlotLineageLocator, lowerPlotWithLineage } from '../../src/pipeline/lineage';
import { defineMarkLower, lowerPlotCandidate } from '../../src/pipeline/lower';
import { createCartesianCoordinate, MARK_REGISTRY } from '../../src/providers';
import { resolveMarkInstances, resolveMarkOperation } from '../../src/resolve/mark';
import type { IRPlotMark } from '../../src/schemas';
import { MarkSchema, PlotSchema, PointMarkSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { compileAndLowerMark } from '../helpers/mark';
import { measureLabel } from '../helpers/text-measurement';

const point = {
  type: 'point',
  encodings: { position: { x: { value: 5 }, y: { value: 5 } } },
  properties: { text: 'target' },
  contributeToDomain: false,
};

const dataPoint = {
  type: 'point',
  encodings: { position: { x: { value: 1 }, y: { value: 2 } } },
  properties: { fill: 'red', color: 'red' },
  contributeToDomain: false,
};

const meanLink = {
  type: 'link',
  encodings: {
    from: { x: { fraction: 'start' }, y: { field: 'mean' } },
    to: { x: { fraction: 'end' }, y: { field: 'mean' } },
  },
  properties: {},
  contributeToDomain: false,
};

const summarize = [
  { operation: { kind: 'summarize', params: { groupBy: [], metrics: [{ kind: 'mean', field: 'y', as: 'mean' }] } } },
];

const sampleRows = [
  { x: 2, y: 2 },
  { x: 8, y: 8 },
];

const plot = (marks: Array<unknown> = [point], reference = 'data', id?: string) =>
  PlotSchema.options[0].parse({
    namespace: 'plot',
    type: 'plot',
    ...(id ? { id } : {}),
    data: { reference },
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    scales: [
      { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
      { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
    ],
    marks,
  });

const dataPlot = (marks: Array<unknown>) => plot(marks, 'rows', 'chart');

const nodes = (child: IRChild): Array<IRNode> =>
  child.type === 'node' ? [child as IRNode] : child.type === 'scope' ? (child as IRScope).children.flatMap(nodes) : [];

const paths = (child: IRChild): Array<IRPath> =>
  child.type === 'path' ? [child as IRPath] : child.type === 'scope' ? (child as IRScope).children.flatMap(paths) : [];

const leaves = (child: IRChild): Array<IRNode | IRPath> =>
  child.type === 'scope'
    ? (child as IRScope).children.flatMap(leaves)
    : child.type === 'node' || child.type === 'path'
      ? child.id === 'chart.plotArea'
        ? []
        : [child as IRNode | IRPath]
      : [];

const lowerGeometry = (mark: IRPlotMark, frame: CoordinateFrame, channels: MarkChannels) => {
  const resolution = resolveMarkOperation(mark, { registry: MARK_REGISTRY });
  return compileAndLowerMark(resolution.operation, resolveMarkInstances(resolution.operation, []), frame, channels);
};

const lowerOpts = { textMeasurer: measureLabel };

describe('独立注释', () => {
  it('无数据行的形状点与文本点应用固定 Node 属性，不为字段绑定生成实例', () => {
    const source = plot([
      { ...point, properties: { shape: 'rectangle', strokeWidth: 2 } },
      { ...point, properties: { text: 'target', font: { size: 24 } } },
      {
        ...point,
        lower: 'test-width-patch',
        encodings: { ...point.encodings, shape: 'shape', channels: { testWidth: 'shape' } },
        properties: {},
      },
    ]);
    const evaluate = vi.fn((row: DataRecord) => (row.shape === 'square' ? 4 : undefined));
    const custom = defineChannel<number>({
      channel: 'testWidth',
      bind: () => ({ evaluate }),
    });
    const customPatch = defineMarkLower({
      name: 'test-width-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (node, ctx) => {
          const value = ctx.channel('testWidth');
          if (typeof value === 'number') node.style = { ...node.style, strokeWidth: value };
        },
      },
    });
    const options = { textMeasurer: measureLabel, definitions: { channels: [custom], markLowers: [customPatch] } };
    const output = nodes(lowerPlotCandidate(source, { data: [] }, options).child);

    expect(output).toHaveLength(2);
    expect(output[0]).toMatchObject({ shape: 'rectangle', style: { strokeWidth: 2 } });
    expect(output[1]).toMatchObject({ text: 'target', style: { font: { size: 24 } } });
    expect(evaluate).not.toHaveBeenCalled();

    const row = { shape: 'square' };
    const withData = nodes(lowerPlotCandidate(source, { data: [row] }, options).child);
    expect(withData).toHaveLength(3);
    expect(withData[2].style?.strokeWidth).toBe(4);
    expect(evaluate.mock.calls).toEqual([[row]]);
  });

  it.each([
    { name: 'label only', properties: {}, encodings: undefined, expected: undefined },
    { name: 'fixed body text', properties: { text: 'Body' }, encodings: undefined, expected: 'Body' },
    { name: 'encoded body text', properties: {}, encodings: { text: 'title' }, expected: 'Bound body' },
    {
      name: 'missing encoded text falls back to fixed text',
      properties: { text: 'Fallback' },
      encodings: { text: 'missing' },
      expected: 'Fallback',
    },
  ])('将点注释主体和附加标签分开：$name', ({ properties, encodings, expected }) => {
    const source = plot([
      {
        type: 'point',
        encodings: { ...encodings, position: { x: { value: 5 }, y: { value: 5 } } },
        properties: {
          ...properties,
          shape: 'circle',
          label: { text: 'A', position: 'top', distance: 8 },
        },
        contributeToDomain: false,
      },
    ]);
    const output = nodes(
      lowerPlotCandidate(source, { data: [{ title: 'Bound body', missing: null }] }, lowerOpts).child,
    );
    expect(output).toHaveLength(1);
    expect(output[0].text).toBe(expected);
    expect(output[0].label).toMatchObject({ text: 'A', position: 'top', distance: 8 });
  });

  it('穿过路径的中间类别并包括两个区间边界', () => {
    const source = plot([
      {
        type: 'link',
        encodings: { from: { x: { value: 'A' }, y: { value: 5 } }, to: { x: { value: 'C' }, y: { value: 5 } } },
        properties: {},
        contributeToDomain: false,
      },
      {
        type: 'point',
        encodings: { position: { x: { value: 'B' }, y: { value: 5 } } },
        properties: {},
        contributeToDomain: false,
      },
      {
        type: 'interval',
        encodings: {
          bounds: { x: { from: { value: 'B' }, to: { value: 'E' } }, y: { from: { value: 2 }, to: { value: 8 } } },
        },
        contributeToDomain: false,
      },
    ]);
    source.coordinate = { type: 'polar2D', x: 'x', y: 'y' };
    source.scales[0] = {
      type: 'band',
      name: 'x',
      domain: ['A', 'B', 'C', 'D', 'E', 'F'],
      paddingInner: 0,
      paddingOuter: 0,
    };
    const output = lowerPlotCandidate(PlotSchema.parse(source), { data: [] }, lowerOpts).child;
    const steps = paths(output)[0].children;
    expect(steps).toHaveLength(3);
    expect(steps[1]).toMatchObject({ kind: 'line', to: nodes(output)[0].position });
    const region = nodes(output)[1];
    expect(region.shape).toMatchObject({ type: 'contour' });
    if (typeof region.shape === 'object' && region.shape.type === 'contour') {
      expect(region.shape.params?.points).toHaveLength(8);
    }
    source.marks[0] = MarkSchema.parse({
      ...source.marks[0],
      properties: { ...source.marks[0].properties, projection: 'screen' },
    });
    expect(paths(lowerPlotCandidate(PlotSchema.parse(source), { data: [] }, lowerOpts).child)[0].children).toHaveLength(
      2,
    );
  });

  it('使用声明的坐标角色和边缘的最终反转范围', () => {
    const scale: PositionScale = {
      map: value => Number(value) * 10,
      domain: [0, 10],
      bandwidth: 0,
      step: 0,
      continuity: 'continuous',
      range: [100, -20],
      ticks: () => ({ values: [], labels: [] }),
    };
    const base = createCartesianCoordinate(scale, scale);
    const frame: CoordinateFrame = { ...base, roles: { x: { scale }, y: { scale } } };
    const mark = PointMarkSchema.parse({
      type: 'point',
      encodings: { position: { x: { fraction: 'end' }, y: { value: 2 } } },
      properties: {},
      contributeToDomain: false,
    });
    expect(nodes(lowerGeometry(mark, frame, {})!)[0].position).toEqual([-20, 20]);
    expect(() => lowerGeometry(mark, { ...frame, projectPoint: () => null }, {})).toThrow(/projection/i);
  });

  it('除非选择加入，否则不会让常量或数据绑定注释扩展推断域，且无行时可贡献显式字面量域', () => {
    const dataMark = {
      type: 'point',
      encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
      properties: { autoPadding: false },
    };
    const constantSource = plot([
      dataMark,
      {
        ...point,
        encodings: { position: { x: { value: 5 }, y: { value: 100 } } },
        properties: { ...point.properties },
      },
    ]);
    constantSource.scales = [
      { type: 'linear', name: 'x', domainPadding: 0 },
      { type: 'linear', name: 'y', domainPadding: 0 },
    ];
    const data = {
      data: [
        { x: 0, y: 0, limit: 100 },
        { x: 10, y: 10, limit: 100 },
      ],
    };
    const withoutConst = nodes(lowerPlotCandidate(constantSource, data, lowerOpts).child);
    constantSource.marks[1] = PointMarkSchema.parse({
      ...point,
      contributeToDomain: true,
      encodings: { position: { x: { value: 5 }, y: { value: 100 } } },
      properties: { ...point.properties },
    });
    const withConst = nodes(lowerPlotCandidate(constantSource, data, lowerOpts).child);
    expect(withoutConst[1].position).not.toEqual(withConst[1].position);

    const fieldSource = dataPlot([
      dataMark,
      {
        ...dataPoint,
        encodings: { position: { x: { value: 5 }, y: { field: 'limit' } } },
        contributeToDomain: false,
      },
    ]);
    fieldSource.scales = [
      { type: 'linear', name: 'x', domainPadding: 0 },
      { type: 'linear', name: 'y', domainPadding: 0 },
    ];
    const withoutField = leaves(lowerPlotCandidate(fieldSource, { rows: data.data }, lowerOpts).child);
    fieldSource.marks[1] = MarkSchema.parse({ ...fieldSource.marks[1], contributeToDomain: true });
    const withField = leaves(lowerPlotCandidate(fieldSource, { rows: data.data }, lowerOpts).child);
    expect(withoutField[1]).not.toEqual(withField[1]);
    expect(withField).toHaveLength(4);

    const literalOnly = plot([{ ...point, contributeToDomain: true, properties: { ...point.properties } }]);
    literalOnly.scales = [
      { type: 'linear', name: 'x', domainPadding: 0 },
      { type: 'linear', name: 'y', domainPadding: 0 },
    ];
    expect(nodes(lowerPlotCandidate(literalOnly, { data: [] }, lowerOpts).child)).toHaveLength(1);
  });

  it('保留声明标识而不声明行值或转换血缘，且仅注释图只执行一次根数据准备', async () => {
    const source = plot([{ ...point, id: 'reference', properties: { ...point.properties } }]);
    const result = lowerPlotWithLineage(
      source,
      { data: [{ privateValue: 17 }] },
      {
        environment: {},
        lineage: { rowValues: { maxRows: 5, fields: ['privateValue'] }, transformScopes: true, markIdentity: true },
      },
    );
    expect(result.lineage.marks[0]).toMatchObject({ markId: 'reference' });
    expect(result.lineage.marks[0]).not.toHaveProperty('rowValues');
    expect(result.lineage.marks[0]).not.toHaveProperty('transformScope');
    expect(result.lineage.data.marks).toEqual([]);

    const executor = createDataTransformExecutor();
    const prepare = vi.spyOn(executor, 'prepare');
    const preparation = await preparePlotData(plot(), {
      dataBindings: { data: { kind: 'rows', rows: [] } },
      dataTransformExecutor: executor,
    });
    const prepared = await preparation.execute();
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(prepared.marks).toEqual([undefined]);
    expect(prepared.root.rows).toEqual([]);
  });

  it('每个实际分面仅绘制一次且不生成缺失分区', () => {
    const { coordinate: _coordinate, ...baseSource } = plot([
      { ...point, id: 'reference', properties: { ...point.properties } },
    ]);
    void _coordinate;
    const source = PlotSchema.parse({
      ...baseSource,
      view: {
        defaultView: 'main',
        arrangements: [
          {
            kind: 'facet',
            id: 'groups',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            view: 'main',
            column: { field: 'group' },
          },
        ],
      },
    });
    const output = lowerPlotCandidate(
      source,
      { data: [{ group: 'a' }, { group: 'a' }, { group: 'b' }] },
      lowerOpts,
    ).child;
    expect(nodes(output).filter(node => node.text === 'target')).toHaveLength(2);
    expect(() => compileTestResult({ type: 'scene', version: 1, children: [output] })).not.toThrow();
  });

  it('绘制参考线与独立区域，并在常量与字段驱动极坐标下保留插值与扇区投影', () => {
    const cartesian = plot([
      {
        type: 'link',
        encodings: {
          from: { x: { fraction: 'start' }, y: { value: 5 } },
          to: { x: { fraction: 'end' }, y: { value: 5 } },
        },
        properties: { stroke: 'red' },
        contributeToDomain: false,
      },
      {
        type: 'interval',
        encodings: {
          bounds: { x: { from: { value: 2 }, to: { value: 8 } }, y: { from: { value: 2 }, to: { value: 8 } } },
        },
        properties: { fill: 'blue' },
        contributeToDomain: false,
      },
    ]);
    const cartesianOut = lowerPlotCandidate(cartesian, { data: [] }, lowerOpts).child;
    expect(paths(cartesianOut)).toHaveLength(1);
    expect(paths(cartesianOut)[0].children).toHaveLength(2);
    expect(paths(cartesianOut)[0].style?.stroke).toBe('red');
    expect(nodes(cartesianOut)).toHaveLength(1);
    expect((cartesianOut as IRScope).children[1]).toMatchObject({ defaults: { node: { style: { fill: 'blue' } } } });

    const constantPolar = plot([
      {
        type: 'link',
        encodings: { from: { x: { value: 0 }, y: { value: 5 } }, to: { x: { value: 5 }, y: { value: 5 } } },
        properties: {},
        contributeToDomain: false,
      },
      {
        type: 'interval',
        encodings: {
          bounds: { x: { from: { value: 0 }, to: { value: 5 } }, y: { from: { value: 2 }, to: { value: 8 } } },
        },
        contributeToDomain: false,
      },
    ]);
    constantPolar.coordinate = { type: 'polar2D', x: 'x', y: 'y' };
    const constantPolarOut = lowerPlotCandidate(constantPolar, { data: [] }, lowerOpts).child;
    expect(paths(constantPolarOut)[0].children.map(step => step.kind)).toEqual(['move', 'arc']);
    expect(nodes(constantPolarOut)[0].shape).toMatchObject({ type: 'sector' });

    const fieldPolar = dataPlot([
      {
        ...meanLink,
        encodings: { from: { x: { value: 0 }, y: { field: 'y' } }, to: { x: { value: 5 }, y: { field: 'y' } } },
      },
      {
        type: 'interval',
        encodings: {
          bounds: { x: { from: { value: 0 }, to: { value: 5 } }, y: { from: { value: 1 }, to: { field: 'y' } } },
        },
        contributeToDomain: false,
      },
    ]);
    fieldPolar.coordinate = { type: 'polar2D', x: 'x', y: 'y' };
    const fieldPolarOut = leaves(lowerPlotCandidate(fieldPolar, { rows: [{ y: 5 }] }, lowerOpts).child);
    expect(fieldPolarOut[0].type === 'path' ? fieldPolarOut[0].children.map(step => step.kind) : []).toEqual([
      'move',
      'arc',
    ]);
    expect(fieldPolarOut[1]).toHaveProperty('shape.type', 'sector');
  });

  it('拒绝同步和异步入口点中缺失的根绑定，且点常量与数据标记经同一坐标系投影', async () => {
    expect(() => lowerPlotCandidate(plot(), {}, lowerOpts).child).toThrow(/data|binding|reference/i);
    await expect(preparePlotData(plot(), { dataBindings: {} })).rejects.toThrow(/binding/i);

    const annotation = lowerPlotCandidate(plot(), { data: [] }, lowerOpts).child;
    const data = lowerPlotCandidate(
      plot([
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { autoPadding: false },
        },
      ]),
      { data: [{ x: 5, y: 5 }] },
      lowerOpts,
    ).child;
    expect(nodes(annotation)[0].position).toEqual(nodes(data)[0].position);
  });
});

describe('数据绑定注释与局部聚合', () => {
  it.each([6, 14, 24])('常量位置在没有数据行时保留固定半径 %s', size => {
    const output = lowerPlotCandidate(
      dataPlot([{ ...dataPoint, properties: { ...dataPoint.properties, size, minimumSize: 2 } }]),
      { rows: [] },
      lowerOpts,
    ).child;
    const { scene } = compileTestResult({ type: 'scene', version: 1, children: [output] });
    const flatten = (items: Array<ScenePrimitive>): Array<ScenePrimitive> =>
      items.flatMap(item => (item.type === 'group' ? flatten(item.children) : [item]));
    const ellipses = flatten(scene.primitives).filter(item => item.type === 'ellipse');
    const dataOutput = lowerPlotCandidate(
      dataPlot([
        {
          ...dataPoint,
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { ...dataPoint.properties, size, minimumSize: 2 },
        },
      ]),
      { rows: [{ x: 1, y: 2 }] },
      lowerOpts,
    ).child;
    const expected = flatten(
      compileTestResult({ type: 'scene', version: 1, children: [dataOutput] }).scene.primitives,
    ).filter(item => item.type === 'ellipse');
    expect(ellipses).toHaveLength(1);
    expect(expected).toHaveLength(1);
    expect(expected[0].rx).toBeGreaterThan(2);
    expect(ellipses[0].rx).toBeCloseTo(expected[0].rx, 3);
    expect(ellipses[0].ry).toBeCloseTo(expected[0].ry, 3);
  });

  it('将每个点和间隔行相同地投影为显式常量', () => {
    const data = dataPlot([
      {
        ...dataPoint,
        id: 'points',
        encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        contributeToDomain: false,
      },
      {
        type: 'interval',
        id: 'regions',
        encodings: {
          bounds: { x: { from: { value: 0 }, to: { field: 'x' } }, y: { from: { value: 0 }, to: { field: 'y' } } },
        },
        properties: { fill: 'blue' },
        contributeToDomain: false,
      },
    ]);
    const output = lowerPlotCandidate(data, { rows: sampleRows }, lowerOpts).child;
    const constant = dataPlot([
      ...sampleRows.map(row => ({
        ...dataPoint,
        encodings: { position: { x: { value: row.x }, y: { value: row.y } } },
      })),
      ...sampleRows.map(row => ({
        type: 'interval',
        encodings: {
          bounds: { x: { from: { value: 0 }, to: { value: row.x } }, y: { from: { value: 0 }, to: { value: row.y } } },
        },
        properties: { fill: 'blue' },
        contributeToDomain: false,
      })),
    ]);
    expect(leaves(output).map(({ id: _id, ...geometry }) => geometry)).toEqual(
      leaves(lowerPlotCandidate(constant, { rows: [] }, lowerOpts).child),
    );
    expect(() => compileTestResult({ type: 'scene', version: 1, children: [output] })).not.toThrow();
  });

  it('计算局部平均值而不改变同级数据视图', () => {
    const output = lowerPlotCandidate(
      dataPlot([
        { ...meanLink, transforms: summarize },
        {
          ...dataPoint,
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          contributeToDomain: false,
        },
      ]),
      { rows: sampleRows },
      lowerOpts,
    ).child;
    const expected = lowerPlotCandidate(
      dataPlot([
        {
          ...meanLink,
          encodings: {
            from: { x: { fraction: 'start' }, y: { value: 5 } },
            to: { x: { fraction: 'end' }, y: { value: 5 } },
          },
        },
      ]),
      { rows: [] },
      lowerOpts,
    ).child;
    expect(leaves(output)[0]).toEqual(leaves(expected)[0]);
    expect(leaves(output)).toHaveLength(3);
  });

  it('使用相同的聚合结果进行异步准备和血缘', async () => {
    const source = dataPlot([{ ...meanLink, id: 'mean', transforms: summarize }]);
    const prepared = await (
      await preparePlotData(source, { dataBindings: { rows: { kind: 'rows', rows: sampleRows } } })
    ).execute();
    expect(prepared.marks[0]?.rows).toMatchObject([{ mean: 5 }]);
    const asyncOutput = lowerPlotCandidate(source, { rows: sampleRows }, lowerOpts, undefined, {
      preparedData: prepared,
    }).child;
    expect(leaves(asyncOutput)).toEqual(leaves(lowerPlotCandidate(source, { rows: sampleRows }, lowerOpts).child));
    const result = lowerPlotWithLineage(
      source,
      { rows: sampleRows },
      {
        ...lowerOpts,
        environment: {},
        lineage: { rowValues: { maxRows: 5, fields: ['mean'] }, transformScopes: true, markIdentity: true },
      },
    );
    expect(result.lineage.marks[0]).toMatchObject({ markId: 'mean', transformScope: { mark: ['summarize'] } });
    expect(result.lineage.data.marks).toHaveLength(1);
  });

  it('拒绝通过聚合删除的字段并跳过缺失的点值', () => {
    expect(
      () =>
        lowerPlotCandidate(
          dataPlot([
            {
              ...dataPoint,
              transforms: summarize,
              encodings: { position: { y: { value: 2 }, x: { field: 'x' } } },
            },
          ]),
          { rows: sampleRows },
          lowerOpts,
        ).child,
    ).toThrow(/field|map|x/i);
    expect(
      leaves(
        lowerPlotCandidate(
          dataPlot([{ ...dataPoint, encodings: { position: { x: { field: 'x' }, y: { value: 2 } } } }]),
          { rows: [{ x: null }] },
          lowerOpts,
        ).child,
      ),
    ).toHaveLength(0);
  });

  it('创建独立的组跨度并公开每条路径的聚合来源索引', () => {
    const source = dataPlot([
      {
        ...meanLink,
        id: 'groups',
        transforms: [
          {
            operation: {
              kind: 'summarize',
              params: {
                groupBy: ['group'],
                metrics: [
                  { kind: 'median', field: 'y', as: 'mean' },
                  { kind: 'min', field: 'x', as: 'start' },
                  { kind: 'max', field: 'x', as: 'end' },
                ],
              },
            },
          },
        ],
        encodings: {
          from: { x: { field: 'start' }, y: { field: 'mean' } },
          to: { x: { field: 'end' }, y: { field: 'mean' } },
        },
      },
    ]);
    const data = {
      rows: [
        { group: 'a', x: 1, y: 2 },
        { group: 'a', x: 4, y: 4 },
        { group: 'b', x: 6, y: 7 },
        { group: 'b', x: 9, y: 9 },
      ],
    };
    const result = leaves(lowerPlotCandidate(source, data, lowerOpts).child);
    expect(result).toHaveLength(2);
    expect(result.map(child => (child.type === 'path' ? child.children : []))).toMatchObject([
      [{ to: [48, 210] }, { to: [192, 210] }],
      [{ to: [288, expect.closeTo(60)] }, { to: [432, expect.closeTo(60)] }],
    ]);
    const locator = createPlotLineageLocator(source, data, { ...lowerOpts, environment: {} });
    expect(locator.datum(0, { markIndex: 0 })?.anchor.meta.sourceIndices).toEqual([0, 1]);
    expect(locator.datum(1, { markIndex: 0 })?.anchor.meta.sourceIndices).toEqual([2, 3]);
    expect(locator.datum(2, { markIndex: 0 })).toBeNull();
  });

  it('聚合实际的分面分区并保留作用域定位器标识', async () => {
    const { coordinate: _coordinate, ...baseSource } = dataPlot([{ ...meanLink, transforms: summarize }]);
    void _coordinate;
    const source = PlotSchema.parse({
      ...baseSource,
      view: {
        defaultView: 'main',
        arrangements: [
          {
            kind: 'facet',
            id: 'groups',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            view: 'main',
            column: { field: 'group' },
          },
        ],
      },
    });
    const data = {
      rows: [
        { group: 'a', y: 2 },
        { group: 'a', y: 4 },
        { group: 'b', y: 8 },
      ],
    };
    const prepared = await (
      await preparePlotData(source, { dataBindings: { rows: { kind: 'rows', rows: data.rows } } })
    ).execute();
    expect(prepared.panels.map(panel => panel[0]?.rows)).toMatchObject([[{ mean: 3 }], [{ mean: 8 }]]);
    expect(leaves(lowerPlotCandidate(source, data, lowerOpts, undefined, { preparedData: prepared }).child)).toEqual(
      leaves(lowerPlotCandidate(source, data, lowerOpts).child),
    );
    const locator = createPlotLineageLocator(source, data, { ...lowerOpts, environment: {} });
    const a = locator.datum(0, { markIndex: 0, facet: { id: 'groups', column: 'a' } });
    const b = locator.datum(0, { markIndex: 0, facet: { id: 'groups', column: 'b' } });
    expect(a?.anchor.meta.sourceIndices).toEqual([0, 1]);
    expect(b?.anchor.meta.sourceIndices).toEqual([2]);
    expect(a?.anchor.position).not.toEqual(b?.anchor.position);
  });

  it('将标记执行策略和声明覆盖应用于注释转换', () => {
    const source = dataPlot([{ ...meanLink, transforms: summarize }]);
    source.dataExecution = { root: { mode: 'builtin' }, marks: { mode: 'external', external: 'fixture' } };
    expect(() => lowerPlotCandidate(source, { rows: sampleRows }, lowerOpts).child).toThrow(/async preparation/i);
    source.marks[0] = MarkSchema.parse({
      ...meanLink,
      transforms: summarize.map(declaration => ({
        ...declaration,
        dataExecution: { mode: 'builtin' },
      })),
    });
    expect(leaves(lowerPlotCandidate(source, { rows: sampleRows }, lowerOpts).child)).toHaveLength(1);
  });

  it('支持 fraction 居中关键字与 [0, 1] 数值，覆盖反转轴、1D、极坐标及 domainPadding 拒收', () => {
    // 笛卡尔 2D：center、0.25/0.75 与反转轴
    const baseCartesian = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'rows' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'point',
          contributeToDomain: false,
          encodings: { position: { x: { fraction: 'center' }, y: { fraction: 'center' } } },
          properties: { text: 'mid' },
        },
        {
          type: 'point',
          contributeToDomain: false,
          encodings: { position: { x: { fraction: 0.25 }, y: { fraction: 0.75 } } },
          properties: { text: 'q1' },
        },
      ],
    });
    const normalNodes = leaves(lowerPlotCandidate(baseCartesian, { rows: [] }, lowerOpts).child).filter(
      child => child.type === 'node',
    );
    expect(normalNodes).toHaveLength(2);
    const [midNode, q1Node] = normalNodes;
    expect(midNode.position).toEqual([240, 150]);
    expect(q1Node.position).toEqual([120, 75]);

    const reversedCartesian = PlotSchema.parse({
      ...baseCartesian,
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0, reverse: true },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0, reverse: true },
      ],
    });
    const reversedNodes = leaves(lowerPlotCandidate(reversedCartesian, { rows: [] }, lowerOpts).child).filter(
      child => child.type === 'node',
    );
    expect(reversedNodes[0].position).toEqual([240, 150]);
    expect(reversedNodes[1].position).toEqual([360, 225]);

    // 笛卡尔 1D：沿单轴比例定位
    const cartesian1D = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'rows' },
      coordinate: { type: 'cartesian1D', x: 'x' },
      scales: [{ type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 }],
      marks: [
        {
          type: 'point',
          contributeToDomain: false,
          encodings: { position: { x: { fraction: 'start' } } },
        },
        {
          type: 'point',
          contributeToDomain: false,
          encodings: { position: { x: { fraction: 'center' } } },
        },
        {
          type: 'point',
          contributeToDomain: false,
          encodings: { position: { x: { fraction: 'end' } } },
        },
      ],
    });
    const nodes1D = leaves(lowerPlotCandidate(cartesian1D, { rows: [] }, lowerOpts).child).filter(
      child => child.type === 'node',
    );
    expect(nodes1D).toHaveLength(3);
    const [startPos, centerPos, endPos] = nodes1D.map(node => node.position as [number, number]);
    expect(centerPos[0]).toBeCloseTo((startPos[0] + endPos[0]) / 2, 6);
    expect(centerPos[1]).toBeCloseTo((startPos[1] + endPos[1]) / 2, 6);

    // 极坐标 2D：角向与径向按 [startAngle, endAngle] 与 [innerRadius, outerRadius] 线性插值
    const polar = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'rows' },
      coordinate: { type: 'polar2D', x: 'theta', y: 'r', startAngle: 0, endAngle: 180, innerRadius: 0.2 },
      scales: [
        { type: 'linear', name: 'theta', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'point',
          contributeToDomain: false,
          encodings: { position: { x: { fraction: 'center' }, y: { fraction: 'start' } } },
        },
        {
          type: 'point',
          contributeToDomain: false,
          encodings: { position: { x: { fraction: 'center' }, y: { fraction: 'center' } } },
        },
        {
          type: 'point',
          contributeToDomain: false,
          encodings: { position: { x: { fraction: 'center' }, y: { fraction: 'end' } } },
        },
      ],
    });
    const polarNodes = leaves(lowerPlotCandidate(polar, { rows: [] }, lowerOpts).child).filter(
      child => child.type === 'node',
    );
    expect(polarNodes).toHaveLength(3);
    const [innerPos, midRadialPos, outerPos] = polarNodes.map(node => node.position as [number, number]);
    expect(midRadialPos[0]).toBeCloseTo((innerPos[0] + outerPos[0]) / 2, 6);
    expect(midRadialPos[1]).toBeCloseTo((innerPos[1] + outerPos[1]) / 2, 6);

    // 点图元启用 domainPadding 时，fraction 位置必须 fail-loud
    const paddedFraction = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'rows' },
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: { kind: 'mark', marks: ['padded-point'] } },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          id: 'padded-point',
          type: 'point',
          encodings: { position: { x: { fraction: 'center' }, y: { value: 5 } } },
        },
      ],
    });
    expect(() => lowerPlotCandidate(paddedFraction, { rows: [] }, lowerOpts).child).toThrow(/fraction/i);
  });
});
