import { defineDataTransform, defineDataTransformImplementation, resolveDataTransformRegistry } from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { literal, strictObject } from 'zod';

import { ChannelDefinitionKind, defineCoordinate } from '../../src/contract';
import type { PositionChannelDefinition } from '../../src/contract';
import { createCoordinateFrame } from '../../src/contract/coordinate/define';
import { preparePlotLineageData } from '../../src/pipeline/expand/data-scopes';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { preparePlotData } from '../../src/pipeline/expand/preparation';
import { readPreparedPlotLineage } from '../../src/pipeline/lineage';
import { collectSourceFieldSets } from '../../src/pipeline/source-fields';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const tagTransformDef = defineDataTransform({
  kind: 'tag-exec',
  paramsSchema: strictObject({ field: NonBlankStringSchema }),
  inputFields: operation => [operation.params.field],
  outputModel: () => ({ kind: 'preserve', outputs: [] }),
});

describe('Batch 2a 统一数据路由与执行资格', () => {
  it('P-012 & P-056: 自定义 PositionChannelDefinition 在缺失 position.x 时生效且保留显式 edge；collectSourceFieldSets 收集分面字段并排除派生字段', async () => {
    const customXChannel: PositionChannelDefinition = {
      kind: ChannelDefinitionKind.Position,
      channel: 'customX',
      role: 'x',
      pick: mark => (mark.encodings as Record<string, unknown> | undefined)?.customX as string | undefined,
    };
    const customYChannel: PositionChannelDefinition = {
      kind: ChannelDefinitionKind.Position,
      channel: 'customY',
      role: 'y',
      pick: mark => (mark.encodings as Record<string, unknown> | undefined)?.customY as string | undefined,
    };
    // 1. 合法 PlotSchema.parse：显式 position.x = { edge: 'start' }（1D 合法位置）不被 customX 覆写，同时缺失的 y 由 customY 补齐
    const specEdge = PlotSchema.parse({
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
          encodings: {
            position: { x: { edge: 'start' } },
            customX: 'xVal',
            customY: 'yVal',
          },
        },
      ],
    });
    const preparedEdge = await preparePlotData(
      specEdge,
      { dataBindings: { d: { kind: 'rows', rows: [{ xVal: 5, yVal: 5 }] } } },
      { definitions: { channels: [customXChannel, customYChannel] } },
    );
    const executedEdge = await preparedEdge.execute();
    const loweredEdge = lowerPlotWithDataArtifact(
      specEdge,
      { d: [{ xVal: 5, yVal: 5 }] },
      {
        layout: { width: 200, height: 100 },
        definitions: { channels: [customXChannel, customYChannel] },
        textMeasurer: measureLabel,
      },
      undefined,
      { preparedData: executedEdge },
    );
    expect(loweredEdge.child.type).toBe('scope');

    // 2. 合法 PlotSchema.parse：完全省略 position，由 customX + customY 完整提供坐标绑定
    const specOmittedPos = PlotSchema.parse({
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
          encodings: {
            customX: 'xVal',
            customY: 'yVal',
          },
        },
      ],
    });
    const preparedOmitted = await preparePlotData(
      specOmittedPos,
      { dataBindings: { d: { kind: 'rows', rows: [{ xVal: 5, yVal: 5 }] } } },
      { definitions: { channels: [customXChannel, customYChannel] } },
    );
    const executedOmitted = await preparedOmitted.execute();
    const loweredOmitted = lowerPlotWithDataArtifact(
      specOmittedPos,
      { d: [{ xVal: 5, yVal: 5 }] },
      {
        layout: { width: 200, height: 100 },
        definitions: { channels: [customXChannel, customYChannel] },
        textMeasurer: measureLabel,
      },
      undefined,
      { preparedData: executedOmitted },
    );
    expect(loweredOmitted.child.type).toBe('scope');

    // collectSourceFieldSets 收集分面字段并排除根变换派生字段
    const deriveFacetDef = defineDataTransform({
      kind: 'derive-facet',
      paramsSchema: strictObject({ field: NonBlankStringSchema }),
      inputFields: operation => [operation.params.field],
      outputModel: () => ({ kind: 'preserve', outputs: [{ field: 'derivedFacet' }] }),
    });
    const facetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      transform: [{ operation: { kind: 'derive-facet', params: { field: 'rawG' } } }],
      scales: [
        { type: 'linear', name: 'x' },
        { type: 'linear', name: 'y' },
      ],
      view: {
        defaultView: 'v',
        views: [{ id: 'v', coordinate: { type: 'cartesian2D', x: 'x', y: 'y' } }],
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            view: 'v',
            row: { field: 'region' },
            column: { field: 'derivedFacet' },
          },
        ],
      },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const fieldSets = collectSourceFieldSets(facetSpec, resolveDataTransformRegistry([deriveFacetDef]));
    expect(fieldSets.sourceFields.has('region')).toBe(true);
    expect(fieldSets.sourceFields.has('derivedFacet')).toBe(false);
    expect(fieldSets.sourceFields.has('rawG')).toBe(true);
  });

  it('P-057: 分面图元局部变换在同步、异步与直接下沉三条路径上仅对匹配面板各执行一次', async () => {
    let calls = 0;
    const tagImpl = defineDataTransformImplementation({
      definition: tagTransformDef,
      apply: rows => {
        calls += 1;
        return rows;
      },
    });
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'v1',
        views: [{ id: 'v1', coordinate: { type: 'cartesian2D', x: 'x', y: 'y' } }],
        arrangements: [{ kind: 'facet', id: 'f', view: 'v1', column: { field: 'g' } }],
      },
      marks: [
        {
          type: 'point',
          coordinateView: 'v1',
          transforms: [{ operation: { kind: 'tag-exec', params: { field: 'x' } } }],
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    const rows = [
      { g: 'A', x: 1, y: 2 },
      { g: 'B', x: 3, y: 4 },
    ];
    const sharedOpts = {
      layout: { width: 300, height: 200 },
      definitions: { dataTransforms: [tagTransformDef] },
      implementations: { dataTransforms: [tagImpl] },
    };

    // 1. 异步准备（2 个面板，根不再重复执行 -> 恰好 2 次）
    calls = 0;
    const prep = await preparePlotData(spec, { dataBindings: { d: { kind: 'rows', rows } } }, sharedOpts);
    const preparedData = await prep.execute();
    expect(calls).toBe(2);
    expect(preparedData.marks[0]).toBeUndefined();

    // 复用于 lowering -> 0 次额外执行
    lowerPlotWithDataArtifact(spec, { d: rows }, { ...sharedOpts, textMeasurer: measureLabel }, undefined, {
      preparedData,
    });
    expect(calls).toBe(2);

    // 2. 同步 preparePlotLineageData -> 恰好 2 次
    calls = 0;
    const syncPrepared = preparePlotLineageData(spec, { d: rows }, sharedOpts, {});
    expect(calls).toBe(2);
    expect(syncPrepared.marks[0]).toBeUndefined();

    // 3. 直接 lowering -> 恰好 2 次
    calls = 0;
    lowerPlotWithDataArtifact(spec, { d: rows }, { ...sharedOpts, textMeasurer: measureLabel });
    expect(calls).toBe(2);
  });

  it('P-049: stroke 已绑定时不触发未消费的 color 回退告警，且 readPreparedPlotLineage 支持透传 definitions', () => {
    const warnings: Array<{ channel: string }> = [];
    const pathSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        { type: 'ordinal', name: 'c', domain: ['ok'], range: ['#111111'] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'path',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            stroke: 'sColor',
            color: { field: 'badColor', scale: 'c' },
          },
        },
      ],
    });
    lowerPlotWithDataArtifact(
      pathSpec,
      {
        d: [
          { x: 0, y: 0, sColor: '#ff0000', badColor: null },
          { x: 5, y: 5, sColor: '#ff0000', badColor: null },
        ],
      },
      {
        layout: { width: 300, height: 200 },
        textMeasurer: measureLabel,
        onWarning: warning => warnings.push({ channel: warning.channel }),
      },
    );
    expect(warnings.filter(w => w.channel === 'color')).toHaveLength(0);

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
      resolve: (_coord, ctx) => ({
        frame: createCoordinateFrame('custom-bound', ['x', 'y'], ([x, y]) => [Number(x), Number(y)]),
        plotArea: { x: 0, y: 0, width: ctx.width, height: ctx.height },
        gridLayers: [],
        axisLayers: [],
      }),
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
  });
});
