import type { IRNode, IRScope } from '@retikz/core';
import { pointAtArcAngle } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import { createPlotLocator } from '../../../src/pipeline';
import type { PlotsLoweringOptions } from '../../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../../src/pipeline/expand/lower';
import type { IRPlot } from '../../../src/schemas';
import { PlotSchema } from '../../../src/schemas';
import { measureLabel } from '../../helpers/text-measurement';

const opts: PlotsLoweringOptions = { layout: { width: 400, height: 400 } };

const share = [
  { label: 'A', value: 25, offset: 0 },
  { label: 'B', value: 75, offset: 18 },
];

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions = opts,
): IRScope => lowerPlotWithDataArtifact(spec, datasets, { ...options, textMeasurer: measureLabel }).child as IRScope;

const firstLayer = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions = opts,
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
): { innerRadius: number; outerRadius: number; startAngle: number; endAngle: number } => {
  const shape = node.shape as { type?: string; params?: Record<string, number> } | undefined;

  expect(shape?.type).toBe('sector');
  return shape!.params as { innerRadius: number; outerRadius: number; startAngle: number; endAngle: number };
};

const vectorPosition = (node: IRNode): [number, number] => {
  const { position } = node;

  expect(Array.isArray(position)).toBe(true);

  if (!Array.isArray(position) || typeof position[0] !== 'number' || typeof position[1] !== 'number') {
    throw new Error('expected cartesian node position');
  }

  return [position[0], position[1]];
};

const pieSpec = (extraMark: Record<string, unknown> = {}, innerRadius = 0): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'share' },
    transform: [{ operation: { kind: 'stack', params: { y: 'value' } } }],
    coordinate: { type: 'polar2D', angle: 'angle', radius: 'radius', innerRadius },
    scales: [
      { type: 'linear', name: 'angle', domainPadding: 0 },
      { type: 'linear', name: 'radius', domainPadding: 0 },
    ],
    marks: [
      {
        type: 'interval',
        encodings: {
          bounds: {
            x: { from: { field: 'y0' }, to: { field: 'y1' } },
            y: { from: { edge: 'start' }, to: { edge: 'end' } },
          },
          color: 'label',
        },
        ...extraMark,
      },
    ],
  });

const pieBounds = {
  x: { from: { field: 'y0' }, to: { field: 'y1' } },
  y: { from: { edge: 'start' as const }, to: { edge: 'end' as const } },
};

describe('IntervalMark projection.pull 与 polar.pull 扇形几何形状', () => {
  it('恒定拉力沿最终中角移动扇区节点中心', () => {
    const spec = pieSpec({ properties: { projection: { pull: 20 } } });
    const nodes = sectorNodes(firstLayer(spec, { share }));

    expect(nodes).toHaveLength(2);

    const params = sectorParams(nodes[0]);

    expect(params.startAngle).toBeCloseTo(0, 6);
    expect(params.endAngle).toBeCloseTo(90, 6);
    expect(nodes[0].position).toEqual(pointAtArcAngle([200, 200], 20, 45));
  });

  it('字段绑定拉动仅移动具有非零字段值的行', () => {
    const nodes = sectorNodes(
      firstLayer(
        pieSpec({
          encodings: { bounds: pieBounds, color: 'label', channels: { 'polar.pull': 'offset' } },
        }),
        {
          share,
        },
      ),
    );

    expect(nodes[0].position).toEqual([200, 200]);
    expect(nodes[1].position).toEqual(pointAtArcAngle([200, 200], 18, 225));
  });

  it('地图通过指定比例拉动并暴露相同的移位定位器锚点', () => {
    const spec = pieSpec({
      encodings: {
        bounds: pieBounds,
        color: 'label',
        channels: { 'polar.pull': { field: 'offset', scale: 'pull' } },
        series: 'label',
      },
      properties: { projection: { pull: 99 } },
    });
    spec.scales.push({ type: 'linear', name: 'pull', domain: [0, 18], range: [0, 36] });
    const nodes = sectorNodes(firstLayer(spec, { share }));
    expect(nodes[0].position).toEqual([200, 200]);
    expect(nodes[1].position).toEqual(pointAtArcAngle([200, 200], 36, 225));
    const locator = createPlotLocator(spec, { share }, { ...opts, environment: {} });
    expect(locator.series('B')?.position).toEqual(locator.datum(1)?.position);
    expect(locator.datum(1)?.position).toEqual(pointAtArcAngle(vectorPosition(nodes[1]), 100, 225));
  });

  it('padAngle 和拉动使用填充扇区中角，无需重写半径', () => {
    const nodes = sectorNodes(
      firstLayer(pieSpec({ properties: { projection: { pull: 12, padAngle: 10 } } }, 0.5), { share }),
    );
    const params = sectorParams(nodes[0]);

    expect(params.startAngle).toBeCloseTo(5, 6);
    expect(params.endAngle).toBeCloseTo(85, 6);
    expect(params.innerRadius).toBeCloseTo(100, 6);
    expect(params.outerRadius).toBeCloseTo(200, 6);
    expect(nodes[0].position).toEqual(pointAtArcAngle([200, 200], 12, 45));
  });

  it('拉零匹配省略的拉', () => {
    const pulled = sectorNodes(firstLayer(pieSpec({ properties: { projection: { pull: 0 } } }), { share }));
    const plain = sectorNodes(firstLayer(pieSpec(), { share }));

    expect(pulled.map(node => node.position)).toEqual(plain.map(node => node.position));
    expect(pulled.map(sectorParams)).toEqual(plain.map(sectorParams));
  });

  it('大的有限拉力保持扇形半径和角度不变', () => {
    const nodes = sectorNodes(firstLayer(pieSpec({ properties: { projection: { pull: 260 } } }), { share }));
    const params = sectorParams(nodes[0]);

    expect(params.innerRadius).toBeCloseTo(0, 6);
    expect(params.outerRadius).toBeCloseTo(200, 6);
    expect(params.startAngle).toBeCloseTo(0, 6);
    expect(params.endAngle).toBeCloseTo(90, 6);
    expect(nodes[0].position).toEqual(pointAtArcAngle([200, 200], 260, 45));
  });

  it('笛卡尔区间拒绝 projection 配置与 polar.pull 伴生通道而不是静默忽略', () => {
    const pullSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'share' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'label' }, y: { field: 'value' } } },
          properties: { projection: { pull: 8 } },
        },
      ],
    });
    const padAngleSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'share' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'label' }, y: { field: 'value' } } },
          properties: { projection: { padAngle: 6 } },
        },
      ],
    });
    const pullChannelSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'share' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: {
            position: { x: { field: 'label' }, y: { field: 'value' } },
            channels: { 'polar.pull': 'offset' },
          },
        },
      ],
    });

    expect(() => expandOf(pullSpec, { share })).toThrow(/projection.*not supported|cartesian2D/i);
    expect(() => expandOf(padAngleSpec, { share })).toThrow(/projection.*not supported|cartesian2D/i);
    expect(() => expandOf(pullChannelSpec, { share })).toThrow(/polar\.pull.*polar2D/i);
  });

  it('旧顶层 encodings.pull 与 encodings.polar 在 Schema 边界即被拒绝', () => {
    expect(() =>
      pieSpec({
        encodings: { bounds: pieBounds, color: 'label', pull: 'offset' },
      }),
    ).toThrow(/pull|unrecognized/i);
    expect(() =>
      pieSpec({
        encodings: { bounds: pieBounds, color: 'label', polar: { pull: 'offset' } },
      }),
    ).toThrow(/polar|unrecognized/i);
  });

  it('PointMark 与 PathMark 拒绝顶层 encodings.polar、未注册 channels.polar 及非 interval 的 channels["polar.pull"]', () => {
    const makeNonIntervalSpec = (markType: 'point' | 'path', channels?: Record<string, string>) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'share' },
        scales: [
          { type: 'band', name: 'x' },
          { type: 'linear', name: 'y', domainPadding: 0 },
        ],
        coordinate: { type: 'polar2D', angle: 'x', radius: 'y' },
        marks: [
          {
            type: markType,
            encodings: {
              position: { x: { field: 'label' }, y: { field: 'value' } },
              ...(channels === undefined ? { polar: 'offset' } : { channels }),
            },
          },
        ],
      });

    expect(() => makeNonIntervalSpec('point')).toThrow(/polar|unrecognized/i);
    expect(() => makeNonIntervalSpec('path')).toThrow(/polar|unrecognized/i);
    expect(() => expandOf(makeNonIntervalSpec('point', { polar: 'offset' }), { share })).toThrow(
      /channel "polar" is not registered/i,
    );
    expect(() => expandOf(makeNonIntervalSpec('path', { polar: 'offset' }), { share })).toThrow(
      /channel "polar" is not registered/i,
    );
    expect(() => expandOf(makeNonIntervalSpec('point', { 'polar.pull': 'offset' }), { share })).toThrow(
      /polar\.pull.*interval/i,
    );
  });

  it('字段绑定的 pull 负值回退到 0 并发出告警，非连续字段仍静态报错', () => {
    const spec = pieSpec({
      encodings: { bounds: pieBounds, color: 'label', channels: { 'polar.pull': 'offset' } },
    });
    const unpulledSpec = pieSpec({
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

  it('定位器基准锚遵循拉动的扇形几何形状', () => {
    const spec = pieSpec({ properties: { projection: { pull: 20 } } });
    const locator = createPlotLocator(spec, { share }, { ...opts, environment: {} });
    const node = sectorNodes(firstLayer(spec, { share }))[0];
    const params = sectorParams(node);
    const midRadius = (params.innerRadius + params.outerRadius) / 2;
    const midAngle = (params.startAngle + params.endAngle) / 2;

    expect(locator.datum(0)?.position).toEqual(pointAtArcAngle(vectorPosition(node), midRadius, midAngle));
  });

  it('定位器系列质心采用拉力基准锚', () => {
    const spec = pieSpec({
      encodings: {
        bounds: pieBounds,
        color: 'label',
        channels: { 'polar.pull': 'offset' },
        series: 'label',
      },
    });
    const locator = createPlotLocator(spec, { share }, { ...opts, environment: {} });

    expect(locator.series('B')?.position).toEqual(locator.datum(1)?.position);
  });

  it('弦插值应用 padAngle 并在轮廓投影之前拉动', () => {
    const spec = pieSpec({
      properties: {
        projection: {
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

  it('空数据下 cartesian2D interval 仍校验并拒绝 projection.pull', () => {
    const badIntervalSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x', domain: ['A'] },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { projection: { pull: 4 } },
        },
      ],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        badIntervalSpec,
        { d: [] },
        { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
      ),
    ).toThrow(/projection.*not supported|cartesian2D/i);
  });
});
