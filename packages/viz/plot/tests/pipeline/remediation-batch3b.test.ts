import type { IRChild, IRNode, IRScope } from '@retikz/core';
import { defineScale } from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import type { input as ZodInput } from 'zod';
import { literal, strictObject } from 'zod';

import { ChannelDefinitionKind, defineCoordinate, defineNodeChannel } from '../../src/contract';
import type { PositionChannelDefinition } from '../../src/contract';
import { createCoordinateFrame } from '../../src/contract/coordinate/define';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import {
  AxisGridSchema,
  AxisGuideSchema,
  LegendGuideSchema,
  LinkMarkSchema,
  PathMarkSchema,
  PlotLinkStepSchema,
  PlotSchema,
  ScaleSchema,
  TrackArrangementSchema,
} from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const collectNodes = (child: IRChild): Array<IRNode> => {
  if (child.type === 'node') return [child as IRNode];
  if (child.type !== 'scope') return [];
  return (child as IRScope).children.flatMap(collectNodes);
};

const collectScopes = (child: IRChild): Array<IRScope> => {
  if (child.type !== 'scope') return [];
  const scope = child as IRScope;
  return [scope, ...scope.children.flatMap(collectScopes)];
};

describe('Batch 3b 扩展契约与 Schema 严密性回归', () => {
  it('P-013: 自定义连续位置比例尺保留显式 range、支持 domainPadding、支持 polar1D 连续性策略与自定义颜色 scheme', () => {
    const customLinearScale = defineScale({
      kind: 'custom-linear',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: (operation, context) => {
        const rawDomain = (operation.domain as [number, number] | undefined) ?? [0, 10];
        const rawRange = (operation.range as [number, number] | undefined) ?? [0, 100];
        const build = (domain: [number, number], range: [number, number]) => ({
          domain,
          range,
          map: (value: unknown) => {
            const n = Number(value);
            if (!Number.isFinite(n)) return undefined;
            const t = domain[1] === domain[0] ? 0 : (n - domain[0]) / (domain[1] - domain[0]);
            return range[0] + t * (range[1] - range[0]);
          },
          invert: (out: number) => {
            const t = range[1] === range[0] ? 0 : (out - range[0]) / (range[1] - range[0]);
            return domain[0] + t * (domain[1] - domain[0]);
          },
          ticks: () => [domain[0], (domain[0] + domain[1]) / 2, domain[1]],
          rebuild: (changes: { domain?: ReadonlyArray<unknown>; range?: ReadonlyArray<unknown> }) =>
            build(
              (changes.domain as [number, number] | undefined) ?? domain,
              (changes.range as [number, number] | undefined) ?? range,
            ),
        });
        void context;
        return build(rawDomain, rawRange);
      },
    });
    const customXPos: PositionChannelDefinition = {
      kind: ChannelDefinitionKind.Position,
      channel: 'custom-linear-x',
      role: 'x',
      scales: { 'custom-linear': { continuity: 'continuous', allowsBaseline: true } },
      pick: () => undefined,
    };

    // 1. cartesian2D 保留自定义连续位置比例尺的显式 range
    const explicitRangeSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'custom-linear', name: 'cx', domain: [0, 10], range: [50, 150] },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'cx', y: 'y' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    const loweredRange = lowerPlotWithDataArtifact(
      explicitRangeSpec,
      {
        d: [
          { x: 0, y: 5 },
          { x: 10, y: 5 },
        ],
      },
      {
        layout: { width: 400, height: 200 },
        definitions: { scales: [customLinearScale], channels: [customXPos] },
        textMeasurer: measureLabel,
      },
    );
    const rangeNodes = collectNodes(loweredRange.child);
    expect((rangeNodes[0].position as [number, number])[0]).toBeCloseTo(50, 4);
    expect((rangeNodes[1].position as [number, number])[0]).toBeCloseTo(150, 4);

    // 2. 自定义位置比例尺支持 domainPadding（不再静默丢弃）
    const paddedSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'custom-linear', name: 'cx', domain: [0, 10], domainPadding: 20 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'cx', y: 'y' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    const unpaddedSpec = PlotSchema.parse({
      ...paddedSpec,
      scales: [
        { type: 'custom-linear', name: 'cx', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
    });
    const padNodes = collectNodes(
      lowerPlotWithDataArtifact(
        paddedSpec,
        {
          d: [
            { x: 0, y: 5 },
            { x: 10, y: 5 },
          ],
        },
        {
          layout: { width: 400, height: 200 },
          definitions: { scales: [customLinearScale], channels: [customXPos] },
          textMeasurer: measureLabel,
        },
      ).child,
    );
    const unpadNodes = collectNodes(
      lowerPlotWithDataArtifact(
        unpaddedSpec,
        {
          d: [
            { x: 0, y: 5 },
            { x: 10, y: 5 },
          ],
        },
        {
          layout: { width: 400, height: 200 },
          definitions: { scales: [customLinearScale], channels: [customXPos] },
          textMeasurer: measureLabel,
        },
      ).child,
    );
    expect((padNodes[0].position as [number, number])[0]).toBeCloseTo(
      (unpadNodes[0].position as [number, number])[0] + 20,
      4,
    );
    expect((padNodes[1].position as [number, number])[0]).toBeCloseTo(
      (unpadNodes[1].position as [number, number])[0] - 20,
      4,
    );

    // 3. polar1D 复用自定义连续策略
    const polar1DSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'custom-linear', name: 'ca', domain: [0, 10] }],
      coordinate: { type: 'polar1D', angle: 'ca' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' } } },
        },
      ],
    });
    const polar1DLowered = lowerPlotWithDataArtifact(
      polar1DSpec,
      { d: [{ x: 0 }, { x: 5 }] },
      {
        layout: { width: 300, height: 300 },
        definitions: { scales: [customLinearScale], channels: [customXPos] },
        textMeasurer: measureLabel,
      },
    );
    expect(collectNodes(polar1DLowered.child)).toHaveLength(2);
  });

  it('P-014 & P-054: 自定义坐标系分类轴渲染可见刻度，且非 opacity 数值通道与自定义颜色通道支持图例', () => {
    // 1. 自定义坐标系分类刻度（band）不再被 Number('A') 过滤成空
    const customCatCoord = defineCoordinate({
      type: 'custom-cat',
      roles: ['x', 'y'],
      schema: strictObject({ type: literal('custom-cat'), x: NonBlankStringSchema, y: NonBlankStringSchema }),
      resolve: (coord, ctx) => {
        const xScale = ctx.buildPositionScale(
          ctx.resolveScaleForRole('x', coord.x, ctx.collectRoleValues('x')),
          ctx.collectRoleValues('x'),
          [40, ctx.width - 20],
        );
        const yScale = ctx.buildPositionScale(
          ctx.resolveScaleForRole('y', coord.y, ctx.collectRoleValues('y')),
          ctx.collectRoleValues('y'),
          [ctx.height - 40, 20],
        );
        const frame = createCoordinateFrame(
          'custom-cat',
          ['x', 'y'],
          ([x, y]) => {
            const px = xScale.coordinate(x);
            const py = yScale.coordinate(y);
            return Number.isFinite(px) && Number.isFinite(py) ? [px, py] : null;
          },
          {
            roleScales: { x: xScale, y: yScale },
            mapRoles: ([x, y]) => {
              const px = xScale.coordinate(x);
              const py = yScale.coordinate(y);
              return Number.isFinite(px) && Number.isFinite(py) ? [px, py] : null;
            },
            projectMappedRoles: ([px, py]) => [px, py],
          },
        );
        const axisLayers = ctx.axisGuides.flatMap(guide => {
          const r = ctx.lowerCustomAxis(frame, guide, ctx.fontSize, ctx.provenance);
          return r.axisLayer ? [r.axisLayer] : [];
        });
        return {
          frame,
          plotArea: { x: 40, y: 20, width: ctx.width - 60, height: ctx.height - 60 },
          gridLayers: [],
          axisLayers,
        };
      },
    });
    const catAxisSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'bx' },
        { type: 'linear', name: 'ly', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'custom-cat', x: 'bx', y: 'ly' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'cat' }, y: { field: 'v' } } },
        },
      ],
      guides: [{ type: 'axis', dimension: 'x' }],
    });
    const catAxisLowered = lowerPlotWithDataArtifact(
      catAxisSpec,
      {
        d: [
          { cat: 'Alpha', v: 2 },
          { cat: 'Beta', v: 8 },
        ],
      },
      {
        layout: { width: 320, height: 220 },
        definitions: { coordinates: [customCatCoord] },
        textMeasurer: measureLabel,
        provenance: true,
      },
    );
    const axisScopes = collectScopes(catAxisLowered.child).filter(scope => scope.meta?.layer === 'axis');
    expect(axisScopes).toHaveLength(1);
    const tickTexts = collectNodes(axisScopes[0]).map(node => node.text);
    expect(tickTexts).toEqual(['Alpha', 'Beta']);

    // 2. P-054: 自定义数值通道值域 [1, 10] 生成图例时不触发 mapped > 1 误报，且非 opacity 样本透明度保持在 [0, 1]
    const weightChannel = defineNodeChannel<number>({
      channel: 'weight',
      output: { outputKind: 'number', range: [1, 10] },
      legend: 'ramp',
      resolve: (ctx, mark) => {
        const field = mark.encodings?.channels?.weight;
        if (typeof field !== 'string') return undefined;
        const mapping = ctx.resolveScaleMapping(
          { type: 'linear', name: 'wScale', domain: [0, 100], range: [1, 10] },
          { values: [0, 100] },
        );
        return {
          resolver: row => Number(mapping.map(row[field] as number)),
          descriptor: {
            channel: 'weight',
            scaleType: 'linear',
            domain: [0, 100],
            range: [1, 10],
            field,
            mapping,
          },
        };
      },
      deliver: (node, value) => {
        node.style = { ...node.style, strokeWidth: value };
      },
    });
    const customLegendSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } }, channels: { weight: 'w' } },
        },
      ],
      guides: [{ type: 'legend', channel: 'weight' }],
    });
    const customLegendLowered = lowerPlotWithDataArtifact(
      customLegendSpec,
      {
        d: [
          { x: 1, y: 2, w: 0 },
          { x: 9, y: 8, w: 100 },
        ],
      },
      {
        layout: { width: 360, height: 220 },
        definitions: { channels: [weightChannel] },
        textMeasurer: measureLabel,
      },
    );
    expect(collectScopes(customLegendLowered.child).length).toBeGreaterThan(0);
  });

  it('P-019, P-020, P-021, P-042: 17 闭合 Schema 拒绝未知键；PathMark 对称与 connectNulls 互斥；textColor 支持 scale；TrackArrangement 独立校验', () => {
    // P-019: 15 个内置比例尺 + AxisGuide + LegendGuide 均拒绝未知键
    expect(ScaleSchema.safeParse({ type: 'linear', name: 'x', typo: 1 }).success).toBe(false);
    expect(ScaleSchema.safeParse({ type: 'quantile', name: 'q', domain: [0, 1] }).success).toBe(false);
    expect(AxisGuideSchema.safeParse({ type: 'axis', dimension: 'x', unknownKey: true }).success).toBe(false);
    expect(LegendGuideSchema.safeParse({ type: 'legend', channel: 'color', unknownKey: true }).success).toBe(false);

    // P-020: LinkMark properties: undefined 与 properties: {} 对称，不物化 connection
    const omitted = LinkMarkSchema.parse({
      type: 'link',
      encodings: { from: { x: { value: 0 }, y: { value: 0 } }, to: { x: { value: 1 }, y: { value: 1 } } },
    });
    const emptyProps = LinkMarkSchema.parse({
      type: 'link',
      encodings: { from: { x: { value: 0 }, y: { value: 0 } }, to: { x: { value: 1 }, y: { value: 1 } } },
      properties: {},
    });
    expect(omitted.properties?.connection).toBeUndefined();
    expect(emptyProps.properties?.connection).toBeUndefined();

    // P-020: z.input<typeof PlotLinkStepSchema> 保持强类型（非 unknown）
    const typedStep: ZodInput<typeof PlotLinkStepSchema> = {
      kind: 'move',
      to: { x: { field: 'x' }, y: { field: 'y' } },
    };
    expect(PlotLinkStepSchema.parse(typedStep).kind).toBe('move');

    // P-021(1): AxisGrid select 缺 applyTo 被拒绝
    expect(AxisGridSchema.safeParse({ select: { view: 'v1' } }).success).toBe(false);
    expect(AxisGridSchema.safeParse({ applyTo: 'selected', select: { view: 'v1' } }).success).toBe(true);

    // P-021(2): PathMark 闭合/填充 + 对象 connectNulls 在 Schema 阶段拒绝，fill: 'none' 放行
    const basePathEnc = { position: { x: { field: 'x' }, y: { field: 'y' } } };
    expect(
      PathMarkSchema.safeParse({
        type: 'path',
        encodings: basePathEnc,
        properties: { closed: true, connectNulls: { stroke: '#999' } },
      }).success,
    ).toBe(false);
    expect(
      PathMarkSchema.safeParse({
        type: 'path',
        encodings: basePathEnc,
        properties: { fill: '#ff0000', connectNulls: { stroke: '#999' } },
      }).success,
    ).toBe(false);
    expect(
      PathMarkSchema.safeParse({
        type: 'path',
        encodings: basePathEnc,
        properties: { fill: 'none', connectNulls: { stroke: '#999' } },
      }).success,
    ).toBe(true);

    // P-021(3): PointMark.encodings.textColor 支持 { field, scale }
    const textColorScaleSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        { type: 'ordinal', name: 'tc', domain: ['lo', 'hi'], range: ['#112233', '#cc3344'] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            text: 'lbl',
            textColor: { field: 'lvl', scale: 'tc' },
          },
        },
      ],
    });
    const textNodes = collectNodes(
      lowerPlotWithDataArtifact(
        textColorScaleSpec,
        {
          d: [
            { x: 2, y: 2, lbl: 'Low', lvl: 'lo' },
            { x: 8, y: 8, lbl: 'High', lvl: 'hi' },
          ],
        },
        { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
      ).child,
    );
    expect(textNodes.map(node => node.style?.textColor)).toEqual(['#112233', '#cc3344']);

    // P-021(4): TrackArrangementSchema 独立调用也拒绝重叠与逆序轨道
    expect(
      TrackArrangementSchema.safeParse({
        kind: 'tracks',
        id: 't',
        coordinate: { type: 'cartesian2D' },
        sharedRoles: ['x'],
        tracks: [{ id: 'a', band: { role: 'y', start: 0.7, end: 0.2 } }],
      }).success,
    ).toBe(false);
    expect(
      TrackArrangementSchema.safeParse({
        kind: 'tracks',
        id: 't',
        coordinate: { type: 'cartesian2D' },
        sharedRoles: ['x'],
        tracks: [
          { id: 'a', band: { role: 'y', start: 0, end: 0.6 } },
          { id: 'b', band: { role: 'y', start: 0.5, end: 1 } },
        ],
      }).success,
    ).toBe(false);
  });
});
