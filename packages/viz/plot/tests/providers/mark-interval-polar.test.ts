import type { IRNode, IRScope } from '@retikz/core';
import { sectorShapeDefinition } from '@retikz/extension';
import { pointAtArcAngle } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import { createPlotLocator } from '../../src/pipeline';
import type { PlotLowerOptions } from '../../src/pipeline';
import { createPlotCompositeDefinitions } from '../../src/pipeline';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

const opts: PlotLowerOptions = { layout: { width: 400, height: 400 } };

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotLowerOptions = opts,
): IRScope => lowerPlotCandidate(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotLowerOptions = opts,
): IRScope => expandOf(spec, datasets, options).children[0] as IRScope;

const sectorNodes = (layer: IRScope): Array<IRNode> => {
  const out: Array<IRNode> = [];

  const walk = (children: ReadonlyArray<unknown>): void => {
    for (const child of children) {
      const node = child as { type?: string; children?: ReadonlyArray<unknown> };
      if (node.type === 'node') out.push(child as IRNode);
      else if (node.type === 'scope' && node.children) walk(node.children);
    }
  };

  walk(layer.children);

  return out;
};

const sectorParams = (
  node: IRNode,
): { innerRadius: number; outerRadius: number; startAngle: number; endAngle: number; cornerRadius?: number } => {
  const shape = node.shape as { type?: string; params?: Record<string, number> } | undefined;

  expect(shape?.type).toBe('sector');

  return shape!.params as {
    innerRadius: number;
    outerRadius: number;
    startAngle: number;
    endAngle: number;
    cornerRadius?: number;
  };
};

const vectorPosition = (node: IRNode): [number, number] => {
  const { position } = node;

  expect(Array.isArray(position)).toBe(true);

  if (!Array.isArray(position) || typeof position[0] !== 'number' || typeof position[1] !== 'number') {
    throw new Error('expected cartesian node position');
  }

  return [position[0], position[1]];
};

describe('IntervalMark polar2D 玫瑰图（sector）', () => {
  const SALES = [
    { month: 'Jan', amount: 3 },
    { month: 'Feb', amount: 6 },
    { month: 'Mar', amount: 9 },
  ];
  const roseSpec = (): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'sales' },
      coordinate: { type: 'polar2D', x: 'cat', y: 'val', interpolation: 'polar' },
      scales: [
        { type: 'band', name: 'cat' },
        { type: 'linear', name: 'val', domainPadding: 0 },
      ],
      marks: [{ type: 'interval', encodings: { position: { x: { field: 'month' }, y: { field: 'amount' } } } }],
    });

  it('每行下沉同心扇区节点，内半径为基线、外半径编码值且角带宽相等', () => {
    const nodes = sectorNodes(firstLayer(roseSpec(), { sales: SALES }));
    const params = nodes.map(sectorParams);

    expect(nodes).toHaveLength(3);
    for (const node of nodes) expect(node.position).toEqual([200, 200]);
    for (const p of params) {
      expect(p.innerRadius).toBeCloseTo(0, 6);
      expect(p.outerRadius).toBeGreaterThan(p.innerRadius);
    }

    const outer = params.map(p => p.outerRadius);
    expect(outer[0]).toBeLessThan(outer[1]);
    expect(outer[1]).toBeLessThan(outer[2]);
    expect(Math.max(...outer)).toBeCloseTo(200, 6);

    const arcs = params.map(p => p.endAngle - p.startAngle);
    expect(arcs[0]).toBeCloseTo(arcs[1], 6);
    expect(arcs[1]).toBeCloseTo(arcs[2], 6);
    expect(arcs[0]).toBeGreaterThan(0);
  });

  it('玫瑰单品类占据全波段，空数据产生无层', () => {
    const single = sectorNodes(firstLayer(roseSpec(), { sales: [{ month: 'Jan', amount: 5 }] }));
    expect(single).toHaveLength(1);
    expect(sectorParams(single[0]).endAngle - sectorParams(single[0]).startAngle).toBeGreaterThan(0);

    expect(expandOf(roseSpec(), { sales: [] }).children).toHaveLength(0);
  });

  it('负值径向柱交换内外半径保持 outerRadius > innerRadius', () => {
    const params = sectorNodes(
      firstLayer(roseSpec(), {
        sales: [
          { month: 'A', amount: -4 },
          { month: 'B', amount: 8 },
        ],
      }),
    ).map(sectorParams);

    for (const p of params) expect(p.outerRadius).toBeGreaterThan(p.innerRadius);
  });

  it('扇区圆角 cornerRadius 与 padAngle 下沉到形状参数并正确编译', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'sales' },
      coordinate: { type: 'polar2D', x: 'cat', y: 'val', innerRadius: 0.45, interpolation: 'polar' },
      scales: [
        { type: 'band', name: 'cat' },
        { type: 'linear', name: 'val', domainPadding: 0 },
      ],
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'month' }, y: { field: 'amount' } } },
          properties: { cornerRadius: 8, projectionOptions: { padAngle: 6 } },
        },
      ],
    });
    const unpaddedSpec = PlotSchema.parse({
      ...spec,
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'month' }, y: { field: 'amount' } } },
          properties: { cornerRadius: 8 },
        },
      ],
    });
    const params = sectorNodes(firstLayer(spec, { sales: SALES })).map(sectorParams);
    const unpaddedParams = sectorNodes(firstLayer(unpaddedSpec, { sales: SALES })).map(sectorParams);

    expect(params).toHaveLength(3);
    for (let index = 0; index < params.length; index++) {
      expect(params[index].innerRadius).toBeGreaterThan(0);
      expect(params[index].cornerRadius).toBe(8);
      expect(params[index].startAngle).toBeCloseTo(unpaddedParams[index].startAngle + 3, 6);
      expect(params[index].endAngle).toBeCloseTo(unpaddedParams[index].endAngle - 3, 6);
    }

    const scene = compileTestResult(
      { version: 1, type: 'scene', children: [roseSpec()] },
      { composites: createPlotCompositeDefinitions({ sales: SALES }, opts), shapes: [sectorShapeDefinition] },
    ).scene;
    expect(scene.primitives.length).toBeGreaterThan(0);
  });
});

describe('IntervalMark polar2D 饼图与环图', () => {
  const SHARE = [
    { label: 'A', value: 3 },
    { label: 'B', value: 5 },
    { label: 'C', value: 2 },
  ];

  const pieSpec = (innerRadius = 0): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'share' },
      transform: [{ operation: { kind: 'stack', params: { y: 'value' } } }],
      coordinate: { type: 'polar2D', x: 'a', y: 'r', innerRadius },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0 },
        { type: 'linear', name: 'r', domainPadding: 0 },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            color: 'label',
            bounds: {
              x: { from: { field: 'y0' }, to: { field: 'y1' } },
              y: { from: { fraction: 'start' }, to: { fraction: 'end' } },
            },
          },
        },
      ],
    });

  it('饼图角度按累积界限无缝铺满整圆且半径满铺全环', () => {
    const nodes = sectorNodes(firstLayer(pieSpec(), { share: SHARE }));
    const params = nodes.map(sectorParams);

    expect(nodes).toHaveLength(3);
    for (const node of nodes) expect(node.position).toEqual([200, 200]);

    expect(params[0].startAngle).toBeCloseTo(0, 6);
    expect(params[0].endAngle).toBeCloseTo(108, 6);
    expect(params[1].startAngle).toBeCloseTo(108, 6);
    expect(params[1].endAngle).toBeCloseTo(288, 6);
    expect(params[2].startAngle).toBeCloseTo(288, 6);
    expect(params[2].endAngle).toBeCloseTo(360, 6);

    for (const p of params) {
      expect(p.innerRadius).toBeCloseTo(0, 6);
      expect(p.outerRadius).toBeCloseTo(200, 6);
    }
  });

  it('环图内部半径来自坐标配置，单片占满整圆', () => {
    const donutParams = sectorNodes(firstLayer(pieSpec(0.5), { share: SHARE })).map(sectorParams);
    for (const p of donutParams) {
      expect(p.innerRadius).toBeCloseTo(100, 6);
      expect(p.outerRadius).toBeCloseTo(200, 6);
    }

    const singleParams = sectorNodes(firstLayer(pieSpec(), { share: [{ label: 'A', value: 7 }] })).map(sectorParams);
    expect(singleParams).toHaveLength(1);
    expect(singleParams[0].startAngle).toBeCloseTo(0, 6);
    expect(singleParams[0].endAngle).toBeCloseTo(360, 6);
  });

  it('饼图颜色分为子范围，缺少累积字段时报错', () => {
    const coloredSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'share' },
      transform: [{ operation: { kind: 'stack', params: { y: 'value' } } }],
      coordinate: { type: 'polar2D', x: 'a', y: 'r' },
      scales: [
        { type: 'linear', name: 'a', domainPadding: 0 },
        { type: 'linear', name: 'r', domainPadding: 0 },
        { type: 'ordinal', name: 'col', range: ['#a', '#b', '#c'] },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            color: { field: 'label', scale: 'col' },
            bounds: {
              x: { from: { field: 'y0' }, to: { field: 'y1' } },
              y: { from: { fraction: 'start' }, to: { fraction: 'end' } },
            },
          },
        },
      ],
    });
    const layer = firstLayer(coloredSpec, { share: SHARE });

    expect(layer.children).toHaveLength(3);
    expect((layer.children[0] as IRScope).defaults?.node?.style?.fill).toBe('#a');
    expect(sectorNodes(layer)).toHaveLength(3);

    const missingBoundsSpec = PlotSchema.parse({
      ...pieSpec(),
      transform: undefined,
    });
    expect(() => expandOf(missingBoundsSpec, { share: SHARE })).toThrow();
  });
});

describe('IntervalMark projection.pull 与 polar.pull 扇形几何形状', () => {
  const share = [
    { label: 'A', value: 25, offset: 0 },
    { label: 'B', value: 75, offset: 18 },
  ];

  const pieBounds = {
    x: { from: { field: 'y0' }, to: { field: 'y1' } },
    y: { from: { fraction: 'start' as const }, to: { fraction: 'end' as const } },
  };

  const piePullSpec = (extraMark: Record<string, unknown> = {}, innerRadius = 0): IRPlot =>
    PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'share' },
      transform: [{ operation: { kind: 'stack', params: { y: 'value' } } }],
      coordinate: { type: 'polar2D', x: 'angle', y: 'radius', innerRadius },
      scales: [
        { type: 'linear', name: 'angle', domainPadding: 0 },
        { type: 'linear', name: 'radius', domainPadding: 0 },
      ],
      marks: [
        {
          type: 'interval',
          encodings: {
            bounds: pieBounds,
            color: 'label',
          },
          ...extraMark,
        },
      ],
    });

  it('恒定拉力沿最终中角移动扇区节点中心并同步定位器锚点', () => {
    const spec = piePullSpec({ properties: { projectionOptions: { pull: 20 } } });
    const nodes = sectorNodes(firstLayer(spec, { share }));

    expect(nodes).toHaveLength(2);
    const params = sectorParams(nodes[0]);
    expect(params.startAngle).toBeCloseTo(0, 6);
    expect(params.endAngle).toBeCloseTo(90, 6);
    expect(nodes[0].position).toEqual(pointAtArcAngle([200, 200], 20, 45));

    const locator = createPlotLocator(spec, { share }, { ...opts, environment: {} });
    const midRadius = (params.innerRadius + params.outerRadius) / 2;
    const midAngle = (params.startAngle + params.endAngle) / 2;
    expect(locator.datum(0)?.position).toEqual(pointAtArcAngle(vectorPosition(nodes[0]), midRadius, midAngle));
  });

  it('字段绑定拉动仅移动非零行，显式比例映射同步定位器与系列锚点', () => {
    const rawNodes = sectorNodes(
      firstLayer(
        piePullSpec({
          encodings: { bounds: pieBounds, color: 'label', channels: { 'polar.pull': 'offset' } },
        }),
        { share },
      ),
    );
    expect(rawNodes[0].position).toEqual([200, 200]);
    expect(rawNodes[1].position).toEqual(pointAtArcAngle([200, 200], 18, 225));

    const scaledSpec = piePullSpec({
      encodings: {
        bounds: pieBounds,
        color: 'label',
        channels: { 'polar.pull': { field: 'offset', scale: 'pull' } },
        series: 'label',
      },
      properties: { projectionOptions: { pull: 99 } },
    });
    scaledSpec.scales.push({ type: 'linear', name: 'pull', domain: [0, 18], range: [0, 36] });
    const scaledNodes = sectorNodes(firstLayer(scaledSpec, { share }));
    expect(scaledNodes[0].position).toEqual([200, 200]);
    expect(scaledNodes[1].position).toEqual(pointAtArcAngle([200, 200], 36, 225));
    const locator = createPlotLocator(scaledSpec, { share }, { ...opts, environment: {} });
    expect(locator.series('B')?.position).toEqual(locator.datum(1)?.position);
    expect(locator.datum(1)?.position).toEqual(pointAtArcAngle(vectorPosition(scaledNodes[1]), 100, 225));
  });

  it('padAngle 与拉动沿填充中角平移，零拉力与省略等价且大拉力不改写半径与角度', () => {
    const padded = sectorNodes(
      firstLayer(piePullSpec({ properties: { projectionOptions: { pull: 12, padAngle: 10 } } }, 0.5), { share }),
    );
    const padParams = sectorParams(padded[0]);
    expect(padParams.startAngle).toBeCloseTo(5, 6);
    expect(padParams.endAngle).toBeCloseTo(85, 6);
    expect(padParams.innerRadius).toBeCloseTo(100, 6);
    expect(padParams.outerRadius).toBeCloseTo(200, 6);
    expect(padded[0].position).toEqual(pointAtArcAngle([200, 200], 12, 45));

    const pulledZero = sectorNodes(
      firstLayer(piePullSpec({ properties: { projectionOptions: { pull: 0 } } }), { share }),
    );
    const plain = sectorNodes(firstLayer(piePullSpec(), { share }));
    expect(pulledZero.map(node => node.position)).toEqual(plain.map(node => node.position));
    expect(pulledZero.map(sectorParams)).toEqual(plain.map(sectorParams));

    const largePull = sectorNodes(
      firstLayer(piePullSpec({ properties: { projectionOptions: { pull: 260 } } }), { share }),
    );
    const largeParams = sectorParams(largePull[0]);
    expect(largeParams.innerRadius).toBeCloseTo(0, 6);
    expect(largeParams.outerRadius).toBeCloseTo(200, 6);
    expect(largeParams.startAngle).toBeCloseTo(0, 6);
    expect(largeParams.endAngle).toBeCloseTo(90, 6);
    expect(largePull[0].position).toEqual(pointAtArcAngle([200, 200], 260, 45));
  });

  it('弦插值应用 padAngle 并在轮廓投影之前拉动', () => {
    const spec = piePullSpec({
      properties: {
        projectionOptions: {
          pull: 20,
          interpolation: 'chord',
          padAngle: 10,
        },
      },
    });
    const node = sectorNodes(firstLayer(spec, { share }))[0];

    expect((node.shape as { type?: string } | undefined)?.type).toBe('contour');
    expect(createPlotLocator(spec, { share }, { ...opts, environment: {} }).datum(0)?.position).toEqual(node.position);
  });

  it('笛卡尔区间拒绝 projectionOptions 与 polar.pull（含空数据），非 interval 标记拒绝 polar.pull', () => {
    const makeRawCartSpec = (markExtra: Record<string, unknown>): IRPlot => ({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'share' },
      scales: [
        { type: 'band', name: 'x', domain: ['A', 'B'] },
        { type: 'linear', name: 'y', domain: [0, 100], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'label' }, y: { field: 'value' } } },
          ...markExtra,
        },
      ],
    });
    const makeCartSpec = (markExtra: Record<string, unknown>) => PlotSchema.parse(makeRawCartSpec(markExtra));

    const pullSpec = makeRawCartSpec({ properties: { projectionOptions: { pull: 8 } } });
    const padSpec = makeRawCartSpec({ properties: { projectionOptions: { padAngle: 6 } } });
    expect(PlotSchema.safeParse(pullSpec).success).toBe(false);
    expect(PlotSchema.safeParse(padSpec).success).toBe(false);
    expect(() => expandOf(pullSpec, { share })).toThrow(/projection.*not supported|cartesian2D/i);
    expect(() => expandOf(makeRawCartSpec({ properties: { projectionOptions: { pull: 4 } } }), { share: [] })).toThrow(
      /projection.*not supported|cartesian2D/i,
    );
    expect(() => expandOf(padSpec, { share })).toThrow(/projection.*not supported|cartesian2D/i);
    expect(() =>
      expandOf(
        makeCartSpec({
          encodings: {
            position: { x: { field: 'label' }, y: { field: 'value' } },
            channels: { 'polar.pull': 'offset' },
          },
        }),
        { share },
      ),
    ).toThrow(/polar\.pull.*polar2D/i);

    const pointPullSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'share' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'label' }, y: { field: 'value' } },
            channels: { 'polar.pull': 'offset' },
          },
        },
      ],
    });
    expect(() => expandOf(pointPullSpec, { share })).toThrow(/polar\.pull.*interval/i);
  });

  it('字段绑定的 pull 负值回退到 0 并发出告警，非连续字段仍静态报错', () => {
    const spec = piePullSpec({
      encodings: { bounds: pieBounds, color: 'label', channels: { 'polar.pull': 'offset' } },
    });
    const unpulledSpec = piePullSpec({
      encodings: { bounds: pieBounds, color: 'label' },
    });

    const warnings: Array<{ code: string; channel: string }> = [];
    const fallbackNode = sectorNodes(
      expandOf(
        spec,
        { share: [{ label: 'A', value: 1, offset: -1 }] },
        { ...opts, onWarning: warning => warnings.push({ code: warning.code, channel: warning.channel }) },
      ),
    )[0];
    const baselineNode = sectorNodes(firstLayer(unpulledSpec, { share: [{ label: 'A', value: 1, offset: 0 }] }))[0];
    expect(vectorPosition(fallbackNode)).toEqual(vectorPosition(baselineNode));
    expect(warnings).toEqual([{ code: 'invalid-channel-value', channel: 'polar.pull' }]);

    expect(() => expandOf(spec, { share: [{ label: 'A', value: 1, offset: 'far' }] })).toThrow(
      /polar\.pull.*continuous/i,
    );
  });
});
