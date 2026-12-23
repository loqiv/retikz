import type { IRChild, IRPath, IRScope } from '@retikz/core';
import { createDataTransformExecutor } from '@retikz/data';
import type { DataTransformImplementationProvider } from '@retikz/data';
import { describe, expect, it } from 'vitest';

import { createPlotLineageLocator, createPlotLocator, preparePlotData } from '../../src/pipeline';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { decodeFacetAddressValue, encodeFacetAddressValue } from '../../src/pipeline/locator';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const collectPathVertices = (
  child: IRChild,
  offset: [number, number] = [0, 0],
): Array<{ points: Array<[number, number]>; meta: Record<string, unknown> }> => {
  if (child.type === 'path') {
    const path = child as IRPath;
    const points = path.children.flatMap(step =>
      'to' in step && Array.isArray(step.to)
        ? [[step.to[0] + offset[0], step.to[1] + offset[1]] as [number, number]]
        : [],
    );
    return [{ points, meta: path.meta ?? {} }];
  }
  if (child.type !== 'scope') return [];
  const scope = child as IRScope;
  let dx = 0;
  let dy = 0;
  for (const transform of scope.transforms ?? []) {
    if (transform.kind === 'translate') {
      dx += transform.x;
      dy += transform.y;
    }
  }
  return scope.children.flatMap(item => collectPathVertices(item, [offset[0] + dx, offset[1] + dy]));
};

describe('Batch 2b Prepared Locator、上下文 Path 定位与类型敏感分面地址', () => {
  it('P-009: createPlotLocator 与 createPlotLineageLocator 直接复用 preparedData，不再重复执行外部变换且不要求 datasets', async () => {
    let executions = 0;
    const provider: DataTransformImplementationProvider<never> = {
      resolve: stage => ({
        kind: 'supported',
        implementation: {
          definition: stage.definition,
          execute: input => {
            if (input.kind !== 'result') throw new Error('expected result input');
            executions += 1;
            return {
              rows: input.result.rows.map(row => ({ ...row, scaled: Number(row.v) * 10 })),
              model: stage.outputModel,
            };
          },
        },
      }),
    };
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'extPlot',
      data: {
        reference: 'ext',
        model: [
          { name: 'x', type: 'continuous' },
          { name: 'v', type: 'continuous' },
        ],
      },
      dataExecution: { mode: 'external', external: 'extProvider' },
      transform: [{ operation: { kind: 'normalize', params: { field: 'v', as: 'scaled' } } }],
      scales: [
        { type: 'linear', name: 'sx', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'sy', domain: [0, 100], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'sx', y: 'sy' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'scaled' } } } }],
    });
    const rows = [
      { x: 2, v: 3 },
      { x: 8, v: 7 },
    ];
    const plan = await preparePlotData(
      spec,
      {
        dataBindings: { ext: { kind: 'rows', rows } },
        dataTransformExecutor: createDataTransformExecutor({
          externalProviders: [{ name: 'extProvider', provider }],
        }),
        lineage: {},
      },
      { provenance: true },
    );
    const prepared = await plan.execute();
    expect(executions).toBe(1);

    // 传入空 datasets 与 preparedData，两个 locator 均不触发重复变换
    const locator = createPlotLocator(spec, {}, { layout: { width: 400, height: 200 }, environment: {} }, prepared);
    const lineageLocator = createPlotLineageLocator(
      spec,
      {},
      { layout: { width: 400, height: 200 }, environment: {}, lineage: { locatorAnchors: true } },
      prepared,
    );
    expect(executions).toBe(1);

    const hit = locator.datum(1);
    const lineageHit = lineageLocator.datum(1);
    expect(hit).not.toBeNull();
    expect(lineageHit).not.toBeNull();
    expect(lineageHit!.anchor.position).toEqual(hit!.position);
    expect(lineageHit!.lineage.queryKind === 'datum' ? lineageHit!.lineage.sourceIdentity?.indices : undefined).toEqual(
      [1],
    );
    expect(lineageHit!.lineage.locatorAnchor?.address).toBe('extPlot.datum.1');

    // 未传 preparedData 且缺少 dataset 或尺寸非法时仍安全返回空 locator
    expect(createPlotLocator(spec, {}, { layout: { width: 400, height: 200 }, environment: {} }).datum(0)).toBeNull();
    expect(
      createPlotLocator(spec, {}, { layout: { width: 0, height: 200 }, environment: {} }, prepared).datum(0),
    ).toBeNull();
  });

  it('P-011: path 图元支持 coordinateView、track 与 facet 上下文定位且含面板偏移与歧义判空', () => {
    // 1. coordinateView 上下文 + 同视图多图元歧义判空
    const multiViewSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'mv',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y1', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y2', domain: [0, 100], domainPadding: 0 },
      ],
      view: {
        defaultView: 'v1',
        views: [
          { id: 'v1', coordinate: { type: 'cartesian2D', x: 'x', y: 'y1' } },
          {
            id: 'v2',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y2' },
            placement: { kind: 'overlay', target: 'v1' },
          },
        ],
      },
      marks: [
        { type: 'path', coordinateView: 'v1', encodings: { position: { x: { field: 'x' }, y: { field: 'a' } } } },
        { type: 'path', coordinateView: 'v2', encodings: { position: { x: { field: 'x' }, y: { field: 'b' } } } },
        { type: 'point', coordinateView: 'v2', encodings: { position: { x: { field: 'x' }, y: { field: 'b' } } } },
      ],
    });
    const mvRows = [
      { x: 0, a: 2, b: 20 },
      { x: 10, a: 8, b: 80 },
    ];
    const mvLocator = createPlotLocator(
      multiViewSpec,
      { d: mvRows },
      { layout: { width: 300, height: 200 }, environment: {} },
    );
    const mvLowered = lowerPlotWithDataArtifact(
      multiViewSpec,
      { d: mvRows },
      { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
    );
    const mvPaths = collectPathVertices(mvLowered.child);

    // v1 仅有一个 path，可通过 coordinateView 与地址字符串定位
    const v1Hit = mvLocator.datum(1, { coordinateView: 'v1' });
    expect(v1Hit).not.toBeNull();
    expect(v1Hit!.position).toEqual(mvPaths[0].points[1]);
    expect(mvLocator.resolve('mv.view.v1.datum.1')?.position).toEqual(mvPaths[0].points[1]);

    // v2 同时含 path 与 point，不指明 markIndex 时歧义判空，指明 markIndex 后精准命中
    expect(mvLocator.datum(1, { coordinateView: 'v2' })).toBeNull();
    const v2PathHit = mvLocator.datum(1, { coordinateView: 'v2', markIndex: 1 });
    expect(v2PathHit).not.toBeNull();
    expect(v2PathHit!.position).toEqual(mvPaths[1].points[1]);

    // 2. track 上下文
    const trackSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'trk',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y1', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y2', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'top',
        arrangements: [
          {
            kind: 'tracks',
            id: 'stack',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y1' },
            sharedRoles: ['x'],
            tracks: [
              { id: 't1', view: 'top', band: { role: 'y', start: 0, end: 0.45 } },
              { id: 't2', view: 'bottom', band: { role: 'y', start: 0.55, end: 1 } },
            ],
          },
        ],
      },
      marks: [
        { type: 'path', coordinateView: 'top', encodings: { position: { x: { field: 'x' }, y: { field: 'a' } } } },
        { type: 'path', coordinateView: 'bottom', encodings: { position: { x: { field: 'x' }, y: { field: 'b' } } } },
      ],
    });
    const trackRows = [
      { x: 0, a: 2, b: 8 },
      { x: 10, a: 8, b: 2 },
    ];
    const trackLocator = createPlotLocator(
      trackSpec,
      { d: trackRows },
      { layout: { width: 320, height: 240 }, environment: {} },
    );
    const trackLowered = lowerPlotWithDataArtifact(
      trackSpec,
      { d: trackRows },
      { layout: { width: 320, height: 240 }, textMeasurer: measureLabel },
    );
    const trackPaths = collectPathVertices(trackLowered.child);
    expect(trackLocator.datum(0, { track: 't2' })?.position).toEqual(trackPaths[1].points[0]);
    expect(trackLocator.resolve('trk.track.t2.datum.1')?.position).toEqual(trackPaths[1].points[1]);

    // 3. facet 上下文（含面板 translate 偏移与无上下文歧义判空）
    const facetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'fc',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'panel',
        views: [{ id: 'panel', coordinate: { type: 'cartesian2D', x: 'x', y: 'y' } }],
        arrangements: [{ kind: 'facet', id: 'f', view: 'panel', column: { field: 'g' } }],
      },
      marks: [{ type: 'path', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const facetRows = [
      { g: 'A', x: 0, y: 2 },
      { g: 'A', x: 10, y: 8 },
      { g: 'B', x: 0, y: 4 },
      { g: 'B', x: 10, y: 6 },
    ];
    const facetLocator = createPlotLocator(
      facetSpec,
      { d: facetRows },
      { layout: { width: 400, height: 200 }, environment: {} },
    );
    const facetLowered = lowerPlotWithDataArtifact(
      facetSpec,
      { d: facetRows },
      { layout: { width: 400, height: 200 }, textMeasurer: measureLabel },
    );
    const facetPaths = collectPathVertices(facetLowered.child);
    expect(facetPaths).toHaveLength(2);

    // 未指定分面时两面板都命中 index=0 -> 歧义返回 null
    expect(facetLocator.datum(0)).toBeNull();
    // 指定 column B 后命中右面板（含 translateX 偏移）
    const panelBHit = facetLocator.datum(1, { facet: { id: 'f', column: 'B' } });
    expect(panelBHit).not.toBeNull();
    expect(panelBHit!.position).toEqual(facetPaths[1].points[1]);
    expect(panelBHit!.position[0]).toBeGreaterThan(facetPaths[0].points[1][0]);
    expect(facetLocator.resolve('fc.facet.f.column.B.datum.1')?.position).toEqual(facetPaths[1].points[1]);
  });

  it('SOL-003: 一维分面地址段保持类型敏感与点号可逆编码，区分 1 与 "1"、true 与 "true"、null 与 "null"', () => {
    const samples = [
      'North',
      '1',
      1,
      1.5,
      -2.25,
      true,
      false,
      'true',
      null,
      'null',
      'v1.2',
      '~n:1',
      '50%2E0',
      'a,b',
      '',
      ['A', 1, 'v1.2', true, null],
    ] as const;

    const encodedSet = new Set<string>();
    for (const sample of samples) {
      const encoded = encodeFacetAddressValue(sample);
      expect(encoded).toBeDefined();
      expect(encoded!.includes('.')).toBe(false);
      expect(encodedSet.has(encoded!)).toBe(false);
      encodedSet.add(encoded!);
      expect(decodeFacetAddressValue(encoded!)).toEqual(sample);
    }

    // 非法编码安全返回 undefined
    expect(decodeFacetAddressValue('~s:%ZZ')).toBeUndefined();
    expect(decodeFacetAddressValue('~n:NaN')).toBeUndefined();
    expect(decodeFacetAddressValue('~unknown:x')).toBeUndefined();
    expect(encodeFacetAddressValue(Number.NaN)).toBeUndefined();

    // 端到端：数值 1、字符串 '1'、含点号字符串 'v1.2'、浮点数 1.5、布尔 true、null 在同一分面中严格区分
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      id: 'typed',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'v',
        views: [{ id: 'v', coordinate: { type: 'cartesian2D', x: 'x', y: 'y' } }],
        arrangements: [{ kind: 'facet', id: 'f', view: 'v', row: { field: 'k' } }],
      },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const rows = [
      { k: 1, x: 2, y: 2 },
      { k: '1', x: 5, y: 5 },
      { k: 'v1.2', x: 8, y: 8 },
      { k: 1.5, x: 3, y: 7 },
      { k: true, x: 6, y: 3 },
      { k: null, x: 4, y: 6 },
    ];
    const lineageLocator = createPlotLineageLocator(
      spec,
      { d: rows },
      {
        layout: { width: 300, height: 600 },
        environment: {},
        lineage: { locatorAnchors: true },
      },
    );

    const numHit = lineageLocator.datum(0, { facet: { id: 'f', row: 1 } });
    const strHit = lineageLocator.datum(0, { facet: { id: 'f', row: '1' } });
    const dotHit = lineageLocator.datum(0, { facet: { id: 'f', row: 'v1.2' } });
    const floatHit = lineageLocator.datum(0, { facet: { id: 'f', row: 1.5 } });
    const boolHit = lineageLocator.datum(0, { facet: { id: 'f', row: true } });
    const nullHit = lineageLocator.datum(0, { facet: { id: 'f', row: null } });

    for (const hit of [numHit, strHit, dotHit, floatHit, boolHit, nullHit]) {
      expect(hit).not.toBeNull();
      const address = hit!.lineage.locatorAnchor?.address;
      expect(address).toBeDefined();
      const resolved = lineageLocator.resolve(address!);
      expect(resolved?.anchor).toEqual(hit!.anchor);
    }

    // 显式核对数值 1 与字符串 '1' 命中不同面板且不混淆
    expect(numHit!.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.~n:1.datum.0');
    expect(strHit!.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.1.datum.0');
    expect(numHit!.anchor.position).not.toEqual(strHit!.anchor.position);
    expect(dotHit!.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.~s:v1%2E2.datum.0');
    expect(floatHit!.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.~n:1%2E5.datum.0');
    expect(boolHit!.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.~b:true.datum.0');
    expect(nullHit!.lineage.locatorAnchor?.address).toBe('typed.facet.f.row.~null.datum.0');

    // 畸形地址永不抛错
    expect(lineageLocator.resolve('typed.facet.f.row.~s:%ZZ.datum.0')).toBeNull();
  });
});
