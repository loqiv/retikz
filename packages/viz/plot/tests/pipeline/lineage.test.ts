import type { IRChild, IRNode, IRScope } from '@retikz/core';
import { defineDataTransformImplementation } from '@retikz/data';
import type { Datasets } from '@retikz/data';
import { defineDataTransform } from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { literal, object, strictObject, union } from 'zod';

import type { IRPlot } from '../../src';
import { createPlotLineageLocator, defineChannel, lowerPlotWithLineage, PlotSchema } from '../../src';
import { createCoordinateFrame, defineCoordinate } from '../../src/contract';
import { preparePlotLineageData, readPreparedPlotLineage } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { measureLabel } from '../helpers/text-measurement';

const SALES = [
  { region: 'East', month: 'Jan', revenue: 3 },
  { region: 'East', month: 'Feb', revenue: 5 },
  { region: 'West', month: 'Jan', revenue: 2 },
  { region: 'West', month: 'Feb', revenue: 4 },
];

const datasets: Datasets = { sales: SALES };

const intensityChannel = defineChannel<number>({
  channel: 'intensity',
  bind: ctx => ({
    evaluate: row => {
      const value = Number(ctx.read(row));
      return Number.isFinite(value) ? value : undefined;
    },
    descriptor: {
      channel: 'intensity',
      scaleType: 'linear',
      domain: [0, 1],
      range: [0.2, 1],
      field: ctx.field,
    },
  }),
  deliver: {
    node: (node, value) => {
      node.style = { ...node.style, opacity: value };
    },
  },
});

const pointSpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    id: 'salesPlot',
    data: { reference: 'sales' },
    scales: [
      { type: 'band', name: 'xRegion' },
      { type: 'linear', name: 'yRevenue' },
    ],
    coordinate: { type: 'cartesian2D', x: 'xRegion', y: 'yRevenue' },
    marks: [
      {
        id: 'points',
        type: 'point',
        encodings: { color: 'month', position: { x: { field: 'region' }, y: { field: 'revenue' } } },
      },
    ],
  });

const summarySpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    id: 'summaryPlot',
    data: { reference: 'sales' },
    transform: [
      {
        operation: {
          kind: 'summarize',
          params: {
            groupBy: ['region'],
            metrics: [{ kind: 'sum', field: 'revenue', as: 'totalRevenue' }],
          },
        },
      },
    ],
    scales: [
      { type: 'band', name: 'xRegion' },
      { type: 'linear', name: 'yRevenue' },
    ],
    coordinate: { type: 'cartesian2D', x: 'xRegion', y: 'yRevenue' },
    marks: [
      {
        id: 'bars',
        type: 'interval',
        transforms: [{ operation: { kind: 'sort', params: { field: 'totalRevenue', order: 'descending' } } }],
        encodings: { position: { x: { field: 'region' }, y: { field: 'totalRevenue' } } },
      },
    ],
  });

const seriesSpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    id: 'salesPlot',
    data: { reference: 'sales' },
    scales: [
      { type: 'band', name: 'xRegion' },
      { type: 'linear', name: 'yRevenue' },
    ],
    coordinate: { type: 'cartesian2D', x: 'xRegion', y: 'yRevenue' },
    marks: [
      {
        id: 'bars',
        type: 'interval',
        encodings: { series: 'month', color: 'month', position: { x: { field: 'region' }, y: { field: 'revenue' } } },
      },
    ],
  });

const extensionChannelSpec = (): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    id: 'extensionPlot',
    data: { reference: 'sales' },
    scales: [
      { type: 'band', name: 'xRegion' },
      { type: 'linear', name: 'yRevenue' },
      { type: 'linear', name: 'intensityScale' },
    ],
    coordinate: { type: 'cartesian2D', x: 'xRegion', y: 'yRevenue' },
    marks: [
      {
        id: 'points',
        type: 'point',
        encodings: {
          channels: { intensity: { field: 'revenue', scale: 'intensityScale' } },
          position: { x: { field: 'region' }, y: { field: 'revenue' } },
        },
      },
    ],
  });

const nodeChildrenOf = (child: IRChild): Array<IRNode> => {
  if (child.type === 'node') return [child as IRNode];
  if (child.type !== 'scope') return [];
  return (child as IRScope).children.flatMap(nodeChildrenOf);
};

describe('绘制血缘运行时间', () => {
  it('记录最小标记血缘，而不将完整血缘写入场景元', () => {
    const { children, lineage } = lowerPlotWithLineage(pointSpec(), datasets, { environment: {}, lineage: {} });

    expect(children).toHaveLength(1);
    expect(lineage.dataReference).toBe('sales');
    expect(lineage.data.root.events.map(event => event.kind)).toContain('source');
    expect(lineage.marks).toEqual([
      expect.objectContaining({
        markIndex: 0,
        markId: 'points',
        markType: 'point',
        transformScope: { root: [], mark: [] },
      }),
    ]);
    expect(nodeChildrenOf(children[0]).some(node => 'lineage' in (node.meta ?? {}))).toBe(false);
  });

  it('当 markIdentity 禁用时保留所需的身份骨架', () => {
    const { lineage } = lowerPlotWithLineage(pointSpec(), datasets, {
      environment: {},
      lineage: { markIdentity: false },
    });

    expect(lineage).toMatchObject({
      plotId: 'salesPlot',
      dataReference: 'sales',
      marks: [{ markIndex: 0, markType: 'point' }],
    });
    expect(lineage.marks[0]).not.toHaveProperty('markId');
  });

  it('将根和标记局部转换范围分开', () => {
    const { lineage } = lowerPlotWithLineage(summarySpec(), datasets, { environment: {}, lineage: {} });

    expect(lineage.data.root.events.filter(event => event.kind === 'transformStep')).toHaveLength(1);
    expect(lineage.marks[0]).toEqual(
      expect.objectContaining({
        transformScope: { root: ['summarize'], mark: ['sort'] },
      }),
    );
    expect(lineage.data.marks[0]?.events.filter(event => event.kind === 'transformStep')).toHaveLength(1);
  });

  it('在根重新排序和标记本地转换后保留原始源标识', () => {
    const spec = pointSpec();
    spec.transform = [{ operation: { kind: 'sort', params: { field: 'revenue', order: 'descending' } } }];
    spec.marks[0].transforms = [{ operation: { kind: 'sort', params: { field: 'revenue', order: 'ascending' } } }];

    const { lineage } = lowerPlotWithLineage(spec, datasets, { environment: {}, lineage: {} });
    const markSource = lineage.data.marks[0]?.events.find(event => event.kind === 'source');

    expect(markSource).toEqual(
      expect.objectContaining({
        sourceIdentity: { mode: 'summary', count: 4, indices: [1, 3, 0, 2], truncated: false },
      }),
    );
  });

  it('仅在启用时记录比例映射、视图上下文和行值', () => {
    const { lineage } = lowerPlotWithLineage(pointSpec(), datasets, {
      environment: {},
      lineage: {
        scaleMappings: true,
        viewContext: true,
        rowValues: { maxRows: 1, fields: ['region', 'revenue'] },
      },
    });

    expect(lineage.scales).toEqual([
      expect.objectContaining({
        name: 'xRegion',
        type: 'band',
        channels: [{ markIndex: 0, channel: 'position.x', field: 'region' }],
      }),
      expect.objectContaining({
        name: 'yRevenue',
        type: 'linear',
        channels: [{ markIndex: 0, channel: 'position.y', field: 'revenue' }],
      }),
    ]);
    expect(lineage.scales?.flatMap(scale => scale.channels ?? []).some(channel => channel.channel === 'color')).toBe(
      false,
    );
    expect(lineage.view).toEqual(expect.objectContaining({ coordinateType: 'cartesian2D' }));
    expect(lineage.marks[0]?.rowValues).toEqual([{ region: 'East', revenue: 3 }]);
  });

  it('为共享 Scene 和血缘产物执行一次根和标记本地转换', () => {
    const applyCounts = { root: 0, mark: 0 };
    const countingTransform = defineDataTransform({
      kind: 'count-lineage-apply',
      paramsSchema: object({ scope: union([literal('root'), literal('mark')]) }),
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });
    const countingTransformImplementation = defineDataTransformImplementation({
      definition: countingTransform,
      apply: (rows, operation) => {
        applyCounts[operation.params.scope] += 1;
        return rows;
      },
    });
    const spec = pointSpec();
    spec.transform = [{ operation: { kind: 'count-lineage-apply', params: { scope: 'root' } } }];
    spec.marks[0].transforms = [{ operation: { kind: 'count-lineage-apply', params: { scope: 'mark' } } }];

    lowerPlotWithLineage(spec, datasets, {
      definitions: { dataTransforms: [countingTransform] },
      implementations: { dataTransforms: [countingTransformImplementation] },
      environment: {},
      lineage: {},
    });

    expect(applyCounts).toEqual({ root: 1, mark: 1 });
  });

  it('针对血缘定位器请求执行一次根和标记本地转换', () => {
    const applyCounts = { root: 0, mark: 0 };
    const countingTransform = defineDataTransform({
      kind: 'count-lineage-locator-apply',
      paramsSchema: object({ scope: union([literal('root'), literal('mark')]) }),
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });
    const countingTransformImplementation = defineDataTransformImplementation({
      definition: countingTransform,
      apply: (rows, operation) => {
        applyCounts[operation.params.scope] += 1;
        return rows;
      },
    });
    const spec = pointSpec();
    spec.transform = [{ operation: { kind: 'count-lineage-locator-apply', params: { scope: 'root' } } }];
    spec.marks[0].transforms = [{ operation: { kind: 'count-lineage-locator-apply', params: { scope: 'mark' } } }];

    createPlotLineageLocator(spec, datasets, {
      definitions: { dataTransforms: [countingTransform] },
      implementations: { dataTransforms: [countingTransformImplementation] },
      environment: {},
      lineage: {},
    });

    expect(applyCounts).toEqual({ root: 1, mark: 1 });
  });

  it('针对单独的 Scene 和血缘下沉请求独立执行转换', () => {
    const applyCounts = { root: 0, mark: 0 };
    const countingTransform = defineDataTransform({
      kind: 'count-independent-lineage-apply',
      paramsSchema: object({ scope: union([literal('root'), literal('mark')]) }),
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });
    const countingTransformImplementation = defineDataTransformImplementation({
      definition: countingTransform,
      apply: (rows, operation) => {
        applyCounts[operation.params.scope] += 1;
        return rows;
      },
    });
    const spec = pointSpec();
    spec.transform = [{ operation: { kind: 'count-independent-lineage-apply', params: { scope: 'root' } } }];
    spec.marks[0].transforms = [{ operation: { kind: 'count-independent-lineage-apply', params: { scope: 'mark' } } }];
    const options = {
      lineage: {},
      definitions: { dataTransforms: [countingTransform] },
      implementations: { dataTransforms: [countingTransformImplementation] },
    };

    lowerPlotWithLineage(spec, datasets, { ...options, environment: {} });
    lowerPlotWithLineage(spec, datasets, { ...options, environment: {} });

    expect(applyCounts).toEqual({ root: 2, mark: 2 });
  });

  it('记录扩展通道字段和声明的比例绑定', () => {
    const { lineage } = lowerPlotWithLineage(extensionChannelSpec(), datasets, {
      definitions: { channels: [intensityChannel] },
      environment: {},

      lineage: { scaleMappings: true },
    });

    expect(lineage.marks[0]?.encoding).toContainEqual({
      channel: 'intensity',
      field: 'revenue',
      scale: 'intensityScale',
    });
    expect(lineage.scales).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'intensityScale',
          channels: [{ markIndex: 0, channel: 'intensity', field: 'revenue' }],
        }),
      ]),
    );
  });

  it('按行数上限采样白名单中的嵌套路径，优先保留同名顶层字段', () => {
    const sales = SALES.map((row, index) => ({
      ...row,
      customer: { city: 'Paris', name: 'unlisted' },
      ...(index === 0 ? { 'customer.city': 'London' } : {}),
    }));
    const { lineage } = lowerPlotWithLineage(
      pointSpec(),
      { sales },
      {
        environment: {},
        lineage: { rowValues: { maxRows: 2, fields: ['customer.city'] } },
      },
    );

    expect(lineage.marks[0]?.rowValues).toEqual([{ 'customer.city': 'London' }, { 'customer.city': 'Paris' }]);
  });

  it('拒绝无界行值选项', () => {
    expect(() =>
      lowerPlotWithLineage(pointSpec(), datasets, {
        environment: {},
        lineage: { rowValues: { maxRows: 0, fields: ['region'] } },
      }),
    ).toThrow(/rowValues.maxRows/);
    expect(() =>
      lowerPlotWithLineage(pointSpec(), datasets, {
        environment: {},
        lineage: { rowValues: { maxRows: 1, fields: [] } },
      }),
    ).toThrow(/rowValues.fields/);
    expect(() =>
      lowerPlotWithLineage(pointSpec(), datasets, {
        environment: {},
        lineage: { rowValues: { maxRows: 1, fields: ['region', ''] } },
      }),
    ).toThrow('plot lineage: rowValues.fields[1] must be a non-empty string');
  });

  it.each([0.5, 1.5, NaN, Infinity])('拒绝 rowValues.maxRows=%s', maxRows => {
    expect(() =>
      lowerPlotWithLineage(pointSpec(), datasets, {
        environment: {},
        lineage: { rowValues: { maxRows, fields: ['region'] } },
      }),
    ).toThrow(/rowValues\.maxRows must be a positive integer/);
  });

  it('使未知变换误差与 createPlotCompositeDefinitions 保持一致', () => {
    const spec = {
      ...pointSpec(),
      transform: [{ operation: { kind: 'missing-transform' as const, params: {} } }],
    };

    expect(() => lowerPlotCandidate(spec, datasets, { textMeasurer: measureLabel }).child).toThrow(/not registered/);
    expect(() => lowerPlotWithLineage(spec, datasets, { environment: {}, lineage: {} })).toThrow(/not registered/);
  });

  it('带视图限定的血缘地址回读同一图元和位置', () => {
    const { coordinate, ...base } = pointSpec();
    const spec = PlotSchema.parse({
      ...base,
      view: { defaultView: 'a', views: ['a', 'b'].map(id => ({ id, coordinate })) },
      marks: [base.marks[0], { ...base.marks[0], id: 'other', coordinateView: 'b' }],
    });
    const locator = createPlotLineageLocator(spec, datasets, { environment: {}, lineage: { locatorAnchors: true } });
    const hit = locator.datum(0, { coordinateView: 'b' });
    expect(hit?.anchor.meta.coordinateView).toBe('b');
    expect(locator.resolve(hit?.lineage.locatorAnchor?.address ?? '')?.anchor).toEqual(hit?.anchor);
  });

  it('组合内的极坐标通过角色绑定记录位置比例尺来源', () => {
    const { coordinate: _coordinate, ...base } = pointSpec();
    void _coordinate;
    const spec = PlotSchema.parse({
      ...base,
      view: {
        defaultView: 'polar',
        views: [{ id: 'polar', coordinate: { type: 'polar2D', x: 'xRegion', y: 'yRevenue' } }],
      },
    });
    const { lineage } = lowerPlotWithLineage(spec, datasets, { environment: {}, lineage: { scaleMappings: true } });
    expect(lineage.scales?.map(scale => scale.channels?.[0].channel)).toEqual(['position.x', 'position.y']);
  });
  it('返回与锚元对齐的定位器血缘', () => {
    const locator = createPlotLineageLocator(pointSpec(), datasets, {
      layout: { width: 480, height: 300 },
      environment: {},

      lineage: { locatorAnchors: true },
    });
    const hit = locator.datum(2);

    expect(hit?.anchor.meta).toEqual(expect.objectContaining({ markIndex: 0, transformedIndex: 2, sourceIndex: 2 }));
    expect(hit?.lineage).toEqual(
      expect.objectContaining({
        queryKind: 'datum',
        markIndex: 0,
        transformedIndex: 2,
        sourceIdentity: { mode: 'summary', count: 1, indices: [2], truncated: false },
      }),
    );
    expect(hit?.lineage.locatorAnchor).toEqual(
      expect.objectContaining({
        address: 'salesPlot.datum.2',
        anchor: hit?.anchor,
      }),
    );
  });

  it('不为系列锚点制作基准血缘', () => {
    const locator = createPlotLineageLocator(seriesSpec(), datasets, {
      layout: { width: 480, height: 300 },
      environment: {},

      lineage: { locatorAnchors: true },
    });
    const hit = locator.series('Jan');

    expect(hit?.lineage).toEqual(
      expect.objectContaining({
        queryKind: 'series',
        markIndex: 0,
        seriesValue: 'Jan',
      }),
    );
    expect('transformedIndex' in (hit?.lineage ?? {})).toBe(false);
    expect(hit?.lineage.locatorAnchor).toEqual(
      expect.objectContaining({
        address: 'salesPlot.series.Jan',
        anchor: hit?.anchor,
      }),
    );
  });

  it('解包 label.channels 且不把 LinkMark steps/MarkTarget 元数据字段记作数据字段', () => {
    const customWeightLabelChannel = defineChannel<number>({
      channel: 'customWeight',
      bind: ctx => ({
        evaluate: row => {
          const value = Number(ctx.read(row));
          return Number.isFinite(value) ? value : undefined;
        },
      }),
      deliver: {
        nodeLabel: () => {},
      },
    });

    const spec: IRPlot = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'linkLineagePlot',
      data: { reference: 'sales' },
      scales: [
        { type: 'band', name: 'xRegion' },
        { type: 'linear', name: 'yRevenue' },
      ],
      coordinate: { type: 'cartesian2D', x: 'xRegion', y: 'yRevenue' },
      marks: [
        {
          id: 'pts',
          type: 'point',
          anchorId: { field: 'revenue' },
          encodings: {
            position: { x: { field: 'region' }, y: { field: 'revenue' } },
            label: {
              text: 'region',
              channels: { customWeight: { field: 'revenue', scale: 'yRevenue' } },
            },
          },
          properties: {
            label: { placement: 'outside' },
          },
        },
        {
          id: 'links',
          type: 'link',
          encodings: {
            steps: [
              { kind: 'move', to: { mark: 'pts', key: { field: 'revenue' }, anchor: 'center', boundary: 'circle' } },
              { kind: 'line', to: { x: { field: 'region' }, y: { field: 'revenue' } } },
            ],
          },
        },
      ],
    });

    const { lineage } = lowerPlotWithLineage(spec, datasets, {
      definitions: { channels: [customWeightLabelChannel] },
      environment: {},
      lineage: {},
    });

    expect(lineage.marks[0].encoding).toEqual(
      expect.arrayContaining([
        { channel: 'label.text', field: 'region' },
        { channel: 'label.customWeight', field: 'revenue', scale: 'yRevenue' },
      ]),
    );
    expect(lineage.marks[1].encoding).toEqual([
      { channel: 'steps.0.to.key', field: 'revenue' },
      { channel: 'steps.1.to.x', field: 'region' },
      { channel: 'steps.1.to.y', field: 'revenue' },
    ]);
  });

  it('readPreparedPlotLineage 支持透传 definitions.coordinates，且缺数据集或零宽返回空血缘定位器', () => {
    const customCoord = defineCoordinate({
      type: 'custom-bound',
      roles: ['x', 'y'],
      schema: strictObject({ type: literal('custom-bound'), u: NonBlankStringSchema, v: NonBlankStringSchema }),
      scaleBinding: {
        read: coord => ({ x: coord.u, y: coord.v }),
        bind: (coord, names) => ({
          ...coord,
          ...(names.x !== undefined ? { u: names.x } : {}),
          ...(names.y !== undefined ? { v: names.y } : {}),
        }),
      },
      layout: (_coord, ctx) => ({
        plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
        ranges: {},
      }),
      createFrame: () =>
        createCoordinateFrame(
          'custom-bound',
          { x: {}, y: {} },
          {
            mapRoles: ([x, y]) => [Number(x), Number(y)],
            projectPoint: ([px, py]) => [px, py],
          },
        ),
    });
    const coordSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'su' },
        { type: 'linear', name: 'sv' },
      ],
      coordinate: { type: 'custom-bound', u: 'su', v: 'sv' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const prepared = preparePlotLineageData(coordSpec, { d: [{ x: 1, y: 2 }] }, {}, {});
    const lineage = readPreparedPlotLineage(coordSpec, prepared, {
      lineage: { scaleMappings: true },
      definitions: { coordinates: [customCoord] },
    });
    expect(lineage.scales?.find(scale => scale.name === 'su')?.channels).toEqual([
      { markIndex: 0, channel: 'position.x', field: 'x' },
    ]);
    expect(lineage.scales?.find(scale => scale.name === 'sv')?.channels).toEqual([
      { markIndex: 0, channel: 'position.y', field: 'y' },
    ]);

    const simpleSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10] },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const validPrepared = preparePlotLineageData(simpleSpec, { d: [{ x: 1, y: 2 }] }, {}, {});
    expect(createPlotLineageLocator(simpleSpec, {}, { environment: {} }).datum(0)).toBeNull();
    expect(
      createPlotLineageLocator(
        simpleSpec,
        {},
        { layout: { width: 0, height: 200 }, environment: {} },
        validPrepared,
      ).datum(0),
    ).toBeNull();
  });

  it('自定义坐标 schema 默认比例尺绑定正确写入 scale lineage，且无法回读的 series(1.5)/含点 plotId 省略 locatorAnchor', () => {
    const defaultedCoord = defineCoordinate({
      type: 'lineage-default-coord',
      schema: strictObject({
        type: literal('lineage-default-coord'),
        u: NonBlankStringSchema.default('su'),
        v: NonBlankStringSchema.default('sv'),
      }),
      roles: ['x', 'y'],
      scaleBinding: {
        read: op => ({ x: op.u, y: op.v }),
        bind: (op, names) => ({
          ...op,
          ...(names.x !== undefined ? { u: names.x } : {}),
          ...(names.y !== undefined ? { v: names.y } : {}),
        }),
      },
      layout: (_op, ctx) => ({
        plotArea: { x: 0, y: 0, width: ctx.size.width, height: ctx.size.height },
        ranges: { x: [0, ctx.size.width] as [number, number], y: [ctx.size.height, 0] as [number, number] },
      }),
      createFrame: (_op, _layout, ctx) =>
        createCoordinateFrame(
          'lineage-default-coord',
          { x: { scale: ctx.scales.x }, y: { scale: ctx.scales.y } },
          {
            mapRoles: ([x, y]) => [ctx.scales.x!.coordinate(x), ctx.scales.y!.coordinate(y)],
            projectPoint: ([px, py]) => [px, py],
          },
        ),
    });

    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'p',
      data: { reference: 'd' },
      coordinate: { type: 'lineage-default-coord' },
      scales: [
        { type: 'linear', name: 'su', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'sv', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'path',
          encodings: { series: 's', position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    const rows = [
      { s: 1.5, x: 1, y: 2 },
      { s: 1.5, x: 8, y: 7 },
    ];
    const lowered = lowerPlotWithLineage(
      spec,
      { d: rows },
      {
        layout: { width: 200, height: 100 },
        lineage: { scaleMappings: true },
        definitions: { coordinates: [defaultedCoord] },
        environment: {},
      },
    );
    expect(lowered.lineage.scales?.find(scale => scale.name === 'su')?.channels).toEqual([
      { markIndex: 0, channel: 'position.x', field: 'x' },
    ]);
    expect(lowered.lineage.scales?.find(scale => scale.name === 'sv')?.channels).toEqual([
      { markIndex: 0, channel: 'position.y', field: 'y' },
    ]);

    const locator = createPlotLineageLocator(
      spec,
      { d: rows },
      {
        layout: { width: 200, height: 100 },
        lineage: { locatorAnchors: true },
        definitions: { coordinates: [defaultedCoord] },
        environment: {},
      },
    );
    // 无 opts 时仍执行可回读验证：series(1.5) 的 "p.series.1.5" 无法回读，故省略 locatorAnchor
    const dottedSeries = locator.series(1.5);
    expect(dottedSeries).not.toBeNull();
    expect(dottedSeries?.lineage.locatorAnchor).toBeUndefined();
    expect(locator.resolve('p.series.1.5')).toBeNull();

    // 普通整数 datum 地址仍可回读并保留 locatorAnchor
    const datumHit = locator.datum(0);
    expect(datumHit?.lineage.locatorAnchor?.address).toBe('p.datum.0');
    expect(locator.resolve('p.datum.0')).not.toBeNull();
  });
});
