import type { IRChild, IRNode, IRPath, IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const rows = [
  { eventX: 0, eventY: 0, volumeX: 10, volumeY: 100, angleA: 0, radiusA: 1, angleB: 300, radiusB: 10 },
  { eventX: 1, eventY: 1, volumeX: 11, volumeY: 200, angleA: 30, radiusA: 2, angleB: 330, radiusB: 20 },
];

const cartesianTrackSpec = {
  namespace: 'plot',
  type: 'plot',
  id: 'lanesPlot',
  data: { reference: 'd' },
  scales: [
    { type: 'linear', name: 'xShared' },
    { type: 'linear', name: 'yLane' },
  ],
  view: {
    defaultView: 'events',
    arrangements: [
      {
        kind: 'track',
        id: 'lanes',
        coordinate: { type: 'cartesian2D', x: 'xShared', y: 'yLane' },
        sharedRoles: ['x'],
        tracks: [
          { id: 'events', view: 'events', band: { role: 'y', start: 0, end: 0.45 } },
          { id: 'volume', view: 'volume', band: { role: 'y', start: 0.55, end: 1 } },
        ],
      },
    ],
  },
  marks: [
    {
      contributeToDomain: true,
      type: 'point',
      coordinateView: 'events',
      encodings: { position: { x: { field: 'eventX' }, y: { field: 'eventY' } } },
      properties: { autoPadding: 'max-radius' },
    },
    {
      contributeToDomain: true,
      type: 'point',
      coordinateView: 'volume',
      encodings: { position: { x: { field: 'volumeX' }, y: { field: 'volumeY' } } },
      properties: { autoPadding: 'max-radius' },
    },
  ],
  guides: [
    { type: 'axis', dimension: 'x', coordinateView: 'events' },
    { type: 'axis', dimension: 'y', coordinateView: 'volume', placement: { kind: 'side', side: 'right' } },
  ],
};

const polarTrackSpec = {
  namespace: 'plot',
  type: 'plot',
  id: 'ringsPlot',
  data: { reference: 'd' },
  scales: [
    { type: 'linear', name: 'angleShared' },
    { type: 'linear', name: 'radiusTrack' },
  ],
  view: {
    defaultView: 'inner',
    arrangements: [
      {
        kind: 'track',
        id: 'rings',
        coordinate: { type: 'polar2D', x: 'angleShared', y: 'radiusTrack' },
        sharedRoles: ['x'],
        tracks: [
          { id: 'inner', view: 'inner', band: { role: 'y', start: 0.2, end: 0.5 } },
          { id: 'outer', view: 'outer', band: { role: 'y', start: 0.7, end: 1 } },
        ],
      },
    ],
  },
  marks: [
    {
      contributeToDomain: true,
      type: 'point',
      coordinateView: 'inner',
      encodings: { position: { x: { field: 'angleA' }, y: { field: 'radiusA' } } },
      properties: { autoPadding: 'max-radius' },
    },
    {
      contributeToDomain: true,
      type: 'point',
      coordinateView: 'outer',
      encodings: { position: { x: { field: 'angleB' }, y: { field: 'radiusB' } } },
      properties: { autoPadding: 'max-radius' },
    },
  ],
};

const parsePlotIR = (spec: unknown) => PlotSchema.parse(spec);

const expandOf = (spec: unknown, provenance = false): IRScope =>
  lowerPlotWithDataArtifact(
    parsePlotIR(spec),
    { d: rows },
    { layout: { width: 480, height: 300 }, textMeasurer: measureLabel, provenance },
  ).child as IRScope;

const isScope = (child: IRChild): child is IRScope => child.type === 'scope';

const isNode = (child: IRChild): child is IRNode => child.type === 'node';

const innerContentOf = (scope: IRScope): IRScope => scope.children.filter(isScope)[0];

const markLayersOf = (scope: IRScope): Array<IRScope> =>
  innerContentOf(scope)
    .children.filter(isScope)
    .filter(child => child.meta?.source === 'plot' && child.meta.layer === 'mark');

const axisLayersOf = (scope: IRScope): Array<IRScope> =>
  innerContentOf(scope)
    .children.filter(isScope)
    .filter(child => child.meta?.source === 'plot' && child.meta.layer === 'axis');

const nodesOf = (scope: IRScope): Array<IRNode> => scope.children.filter(isNode);

const xValuesOf = (scope: IRScope): Array<number> => nodesOf(scope).map(node => (node.position as [number, number])[0]);

const yValuesOf = (scope: IRScope): Array<number> => nodesOf(scope).map(node => (node.position as [number, number])[1]);

const distancesFromCenter = (scope: IRScope, center: [number, number]): Array<number> =>
  nodesOf(scope).map(node => {
    const [x, y] = node.position as [number, number];
    return Math.hypot(x - center[0], y - center[1]);
  });

describe('轨道视图下沉与投影', () => {
  it('显式视图的命名槽位与直接绑定轨道投影一致', () => {
    const spec = cartesianTrackSpec;
    const coordinate = spec.view.arrangements[0].coordinate;
    const slotted = {
      ...spec,
      view: {
        ...spec.view,
        views: [{ id: 'placed', coordinate, placement: { kind: 'slot', arrangement: 'lanes', slot: 'events' } }],
      },
      marks: [{ ...spec.marks[0], coordinateView: 'placed' }, spec.marks[1]],
    };
    expect(yValuesOf(markLayersOf(expandOf(slotted, true))[0])).toEqual(
      yValuesOf(markLayersOf(expandOf(spec, true))[0]),
    );
  });

  it('笛卡尔轨道共享 x 并使用独立的 y 波段', () => {
    const outer = expandOf(cartesianTrackSpec, true);
    const [events, volume] = markLayersOf(outer);

    expect(Math.max(...xValuesOf(events))).toBeLessThan(Math.min(...xValuesOf(volume)));
    expect(Math.min(...yValuesOf(events))).toBeGreaterThan(Math.max(...yValuesOf(volume)));
  });

  it('极环共享角角色并使用不同的半径带', () => {
    const outer = expandOf(polarTrackSpec, true);
    const [inner, outerRing] = markLayersOf(outer);
    const center: [number, number] = [150, 150];

    expect(Math.max(...distancesFromCenter(inner, center))).toBeLessThan(
      Math.min(...distancesFromCenter(outerRing, center)),
    );
  });

  it('单轨与空 sharedRoles 轨道正常下沉', () => {
    const singleSpec = {
      ...cartesianTrackSpec,
      view: {
        defaultView: 'events',
        arrangements: [
          {
            kind: 'track',
            id: 'single',
            coordinate: { type: 'cartesian2D', x: 'xShared', y: 'yLane' },
            sharedRoles: ['x'],
            tracks: [{ id: 'events', view: 'events', band: { role: 'y', start: 0, end: 1 } }],
          },
        ],
      },
      marks: [cartesianTrackSpec.marks[0]],
      guides: [],
    };
    const emptySharedRolesSpec = {
      ...cartesianTrackSpec,
      view: {
        ...cartesianTrackSpec.view,
        arrangements: [
          {
            ...cartesianTrackSpec.view.arrangements[0],
            sharedRoles: [],
            frame: 'shared',
          },
        ],
      },
    };

    expect(markLayersOf(expandOf(singleSpec, true))).toHaveLength(1);
    expect(markLayersOf(expandOf(emptySharedRolesSpec, true))).toHaveLength(2);
  });

  it('辅助线绑定轨道视图且标记层携带排列与轨道来源元数据', () => {
    const outer = expandOf(cartesianTrackSpec, true);
    const [events, volume] = markLayersOf(outer);

    expect(axisLayersOf(outer).map(axis => axis.meta?.dimension)).toEqual(['x', 'y']);
    expect(events.meta).toMatchObject({ arrangement: 'lanes', track: 'events' });
    expect(volume.meta).toMatchObject({ arrangement: 'lanes', track: 'volume' });
  });

  it('未知的共享角色在下降过程中失败', () => {
    const spec = {
      ...cartesianTrackSpec,
      view: {
        ...cartesianTrackSpec.view,
        arrangements: [
          {
            ...cartesianTrackSpec.view.arrangements[0],
            sharedRoles: ['theta'],
          },
        ],
      },
    };

    expect(() => expandOf(spec, true)).toThrow(/shared role|theta/i);
  });

  it('保持轨道轴边界，同时抖动缩小映射位置', () => {
    const baseline = expandOf(cartesianTrackSpec, true);
    const jittered = expandOf(
      {
        ...cartesianTrackSpec,
        marks: cartesianTrackSpec.marks.map(mark => ({
          ...mark,
          properties: {
            ...mark.properties,
            placement: { adjustments: [{ kind: 'jitter', role: 'y', span: 20, seed: 7 }] },
          },
        })),
      },
      true,
    );
    const axisLines = (scope: IRScope) =>
      axisLayersOf(scope).map(layer => layer.children.find(child => child.type === 'path'));
    expect(axisLines(baseline)).toHaveLength(2);
    expect(axisLines(jittered)).toEqual(axisLines(baseline));
    expect(markLayersOf(jittered).map(yValuesOf)).not.toEqual(markLayersOf(baseline).map(yValuesOf));
  });
});

describe('轨道策略路由与比例尺冲突校验', () => {
  const collectScopes = (child: IRChild): Array<IRScope> =>
    child.type === 'scope' ? [child as IRScope, ...(child as IRScope).children.flatMap(collectScopes)] : [];
  const collectPaths = (child: IRChild): Array<IRPath> =>
    child.type === 'path'
      ? [child as IRPath]
      : child.type === 'scope'
        ? (child as IRScope).children.flatMap(collectPaths)
        : [];

  it('tracks 支持 policy.axis=outer/local 与 policy.scale=shared/independent，并分发外轨与极坐标首尾角轴', () => {
    const makeTrackSpec = (axisMode: 'outer' | 'local', yScaleMode: 'shared' | 'independent') =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        id: 'trk',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x', domainPadding: 0 },
          { type: 'linear', name: 'y', domainPadding: 0 },
        ],
        view: {
          defaultView: 't1',
          arrangements: [
            {
              kind: 'track',
              id: 'lanes',
              coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
              sharedRoles: ['x'],
              policy: { axis: { x: axisMode }, scale: { y: yScaleMode }, grid: { x: 'local' } },
              tracks: [
                { id: 't1', view: 't1', band: { role: 'y', start: 0, end: 0.45 } },
                { id: 't2', view: 't2', band: { role: 'y', start: 0.55, end: 1 } },
              ],
            },
          ],
        },
        marks: [
          { type: 'point', coordinateView: 't1', encodings: { position: { x: { field: 'x' }, y: { field: 'y1' } } } },
          { type: 'point', coordinateView: 't2', encodings: { position: { x: { field: 'x' }, y: { field: 'y2' } } } },
        ],
        guides: [
          { type: 'axis', dimension: 'x', coordinateView: 't1' },
          { type: 'axis', dimension: 'x', coordinateView: 't2' },
        ],
      });
    const sampleRows = [
      { x: 0, y1: 0, y2: 0 },
      { x: 10, y1: 10, y2: 100 },
    ];
    const outerLowered = lowerPlotWithDataArtifact(
      makeTrackSpec('outer', 'shared'),
      { d: sampleRows },
      { layout: { width: 320, height: 240 }, textMeasurer: measureLabel, provenance: true },
    );
    const localLowered = lowerPlotWithDataArtifact(
      makeTrackSpec('local', 'independent'),
      { d: sampleRows },
      { layout: { width: 320, height: 240 }, textMeasurer: measureLabel, provenance: true },
    );
    const outerXAxes = collectScopes(outerLowered.child).filter(
      scope => scope.meta?.layer === 'axis' && scope.meta.dimension === 'x',
    );
    const localXAxes = collectScopes(localLowered.child).filter(
      scope => scope.meta?.layer === 'axis' && scope.meta.dimension === 'x',
    );
    expect(outerXAxes).toHaveLength(1);
    expect(outerXAxes[0].meta?.track).toBe('t1');
    expect(localXAxes).toHaveLength(2);
    expect(outerLowered.dataArtifact.frameByCoordinateScopeId.get('t1')?.roleScales?.y?.domain()).toEqual([0, 100]);
    expect(localLowered.dataArtifact.frameByCoordinateScopeId.get('t1')?.roleScales?.y?.domain()).toEqual([0, 10]);

    const topAxisSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y1', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y2', domain: [0, 10], domainPadding: 0 },
      ],
      view: {
        defaultView: 'bottomTrack',
        arrangements: [
          {
            kind: 'track',
            id: 'stack',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y1' },
            sharedRoles: ['x'],
            policy: { axis: { x: 'outer' } },
            tracks: [
              { id: 'bottomTrack', view: 'bottomTrack', band: { role: 'y', start: 0, end: 0.45 } },
              {
                id: 'topTrack',
                view: 'topTrack',
                coordinate: { type: 'cartesian2D', x: 'x', y: 'y2' },
                band: { role: 'y', start: 0.55, end: 1 },
              },
            ],
          },
        ],
      },
      marks: [
        {
          type: 'point',
          coordinateView: 'bottomTrack',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
        {
          type: 'point',
          coordinateView: 'topTrack',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
      guides: [
        { type: 'axis', coordinateView: 'bottomTrack', dimension: 'x', placement: { kind: 'side', side: 'top' } },
      ],
    });
    const topLowered = lowerPlotWithDataArtifact(
      topAxisSpec,
      {
        d: [
          { x: 2, y: 5 },
          { x: 8, y: 5 },
        ],
      },
      { layout: { width: 320, height: 240 }, textMeasurer: measureLabel },
    );
    expect(
      collectScopes(topLowered.child).some(
        scope =>
          (scope.meta as Record<string, unknown> | undefined)?.track === 'topTrack' && collectPaths(scope).length > 0,
      ),
    ).toBe(true);

    for (const [startAngle, endAngle] of [
      [0, 180],
      [180, 0],
    ] as const) {
      const polarSpec = PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'a', domain: [0, 10], domainPadding: 0 },
          { type: 'linear', name: 'r', domain: [0, 10], domainPadding: 0 },
        ],
        view: {
          defaultView: 'first',
          arrangements: [
            {
              kind: 'track',
              id: 'arcs',
              coordinate: { type: 'polar2D', x: 'a', y: 'r', startAngle, endAngle },
              sharedRoles: ['y'],
              policy: { axis: { y: 'outer' } },
              tracks: [
                { id: 'first', view: 'first', band: { role: 'x', start: 0, end: 0.45 } },
                { id: 'second', view: 'second', band: { role: 'x', start: 0.55, end: 1 } },
              ],
            },
          ],
        },
        marks: [
          { type: 'point', coordinateView: 'first', encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } } },
          {
            type: 'point',
            coordinateView: 'second',
            encodings: { position: { x: { field: 'a' }, y: { field: 'r' } } },
          },
        ],
        guides: [
          { type: 'axis', dimension: 'y', placement: { kind: 'edge', edge: 'start' } },
          { type: 'axis', dimension: 'y', placement: { kind: 'edge', edge: 'end' } },
        ],
      });
      const polarLowered = lowerPlotWithDataArtifact(
        polarSpec,
        { d: [{ a: 5, r: 5 }] },
        { layout: { width: 320, height: 240 }, textMeasurer: measureLabel },
      );
      expect(
        collectScopes(polarLowered.child).some(
          scope =>
            (scope.meta as Record<string, unknown> | undefined)?.track === 'first' && collectPaths(scope).length > 0,
        ),
      ).toBe(true);
      expect(
        collectScopes(polarLowered.child).some(
          scope =>
            (scope.meta as Record<string, unknown> | undefined)?.track === 'second' && collectPaths(scope).length > 0,
        ),
      ).toBe(true);
    }
  });

  it('tracks policy.scale 对冲突具名比例尺与未知角色显式报错', () => {
    const conflictSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10] },
        { type: 'linear', name: 'yA', domain: [0, 10] },
        { type: 'linear', name: 'yB', domain: [0, 100] },
      ],
      view: {
        defaultView: 't1',
        arrangements: [
          {
            kind: 'track',
            id: 'tr',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'yA' },
            sharedRoles: ['x'],
            policy: { scale: { y: 'shared' } },
            tracks: [
              {
                id: 't1',
                view: 't1',
                coordinate: { type: 'cartesian2D', x: 'x', y: 'yA' },
                band: { role: 'y', start: 0, end: 0.45 },
              },
              {
                id: 't2',
                view: 't2',
                coordinate: { type: 'cartesian2D', x: 'x', y: 'yB' },
                band: { role: 'y', start: 0.55, end: 1 },
              },
            ],
          },
        ],
      },
      marks: [
        { type: 'point', coordinateView: 't1', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
        { type: 'point', coordinateView: 't2', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
      ],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        conflictSpec,
        { d: [{ x: 1, y: 5 }] },
        { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
      ),
    ).toThrow(/conflicting scale bindings/);

    const unknownRoleSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'linear', name: 'x', domain: [0, 10] }],
      view: {
        defaultView: 't1',
        arrangements: [
          {
            kind: 'track',
            id: 'tr',
            coordinate: { type: 'cartesian2D', x: 'x' },
            sharedRoles: ['x'],
            policy: { scale: { ghost: 'shared' } },
            tracks: [{ id: 't1', view: 't1', band: { role: 'y', start: 0, end: 1 } }],
          },
        ],
      },
      marks: [
        { type: 'point', coordinateView: 't1', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } },
      ],
    });
    expect(() =>
      lowerPlotWithDataArtifact(
        unknownRoleSpec,
        { d: [{ x: 1, y: 5 }] },
        { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
      ),
    ).toThrow(/unknown coordinate role "ghost"/);
  });
});
