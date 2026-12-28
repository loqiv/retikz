import type { IRNode, IRScope } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { describe, expect, it } from 'vitest';
import { literal, number, strictObject } from 'zod';

import { createPlotLocator } from '../../src';
import type {
  PositionScale,
  RoleAdjustmentExecutionContext,
  RolePositionAdjustmentDefinition,
  ScreenPositionAdjustmentDefinition,
} from '../../src/contract';
import { createCoordinateFrame, defineCoordinate } from '../../src/contract';
import { lowerPlotCandidate } from '../../src/pipeline/lower';
import { jitterPositionAdjustmentDefinition } from '../../src/providers';
import type { IRPlot, IRPlotJitterPositionAdjustment } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { frameByScopeOf, framesOf } from '../helpers/plan';
import { measureLabel } from '../helpers/text-measurement';

const rows = [
  { category: 'A', value: 1 },
  { category: 'A', value: 2 },
  { category: 'B', value: 3 },
];

const specOf = (adjustments?: Array<Record<string, unknown>>): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'point', name: 'x' },
      { type: 'linear', name: 'y', domainPadding: 0 },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        properties: { ...(adjustments === undefined ? {} : { placement: { adjustments } }) },
        encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } },
      },
    ],
  });

const loweredOf = (
  spec: IRPlot,
  options: Omit<Parameters<typeof lowerPlotCandidate>[2], 'textMeasurer'> = {},
  data: Array<DataRecord> = rows,
) =>
  lowerPlotCandidate(
    spec,
    { d: data },
    { ...options, layout: { width: 200, height: 100, ...options.layout }, textMeasurer: measureLabel },
  );

const positionsOf = (
  spec: IRPlot,
  options: Omit<Parameters<typeof lowerPlotCandidate>[2], 'textMeasurer'> = {},
  data: Array<DataRecord> = rows,
): Array<[number, number]> => {
  const root = loweredOf(spec, options, data).child as IRScope;
  const nodes: Array<IRNode> = [];

  const visit = (scope: IRScope): void => {
    for (const child of scope.children) {
      if ('namespace' in child) continue;
      if (child.type === 'node' && Array.isArray(child.position)) nodes.push(child);
      if (child.type === 'scope') visit(child);
    }
  };

  visit(root);

  return nodes.map(node => node.position as [number, number]);
};

const defaultFrameOf = (spec: IRPlot, data: Array<DataRecord> = rows) => framesOf(loweredOf(spec, {}, data).plan)[0];

describe('标记放置管线', () => {
  it('当省略抖动默认值时，使用比率 0.3 和种子 0', () => {
    const implicit = positionsOf(specOf([{ kind: 'jitter', role: 'x' }]));
    const explicit = positionsOf(specOf([{ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 0.3 }, seed: 0 }]));
    const previousDefault = positionsOf(
      specOf([{ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 0.8 }, seed: 0 }]),
    );

    expect(implicit).toEqual(explicit);
    expect(implicit).not.toEqual(previousDefault);
  });

  it('在比例映射后应用确定性比率抖动', () => {
    const spec = specOf([{ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 0.8 }, seed: 3 }]);
    const first = positionsOf(spec);
    const second = positionsOf(spec);
    const base = positionsOf(specOf());

    expect(first).toEqual(second);
    expect(
      positionsOf(specOf([{ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 0.8 }, seed: 2 ** 32 + 3 }])),
    ).toEqual(first);
    expect(first.some((position, index) => position[0] !== base[index][0])).toBe(true);

    for (let index = 0; index < first.length; index += 1) {
      expect(Math.abs(first[index][0] - base[index][0])).toBeLessThan(80);
      expect(first[index][1]).toBe(base[index][1]);
    }
  });

  it('抖动随机采样与迁移前逐比特等价（含 uniform、normal、null 槽位顺序与 2 ** 32 环绕）', () => {
    const scale: PositionScale = {
      coordinate: value => Number(value),
      domain: () => [0, 1, 2],
      bandwidth: 0,
      step: 100,
      ticks: () => ({ values: [0, 1, 2], labels: ['0', '1', '2'] }),
      range: () => [0, 300],
    };
    const context: RoleAdjustmentExecutionContext = {
      width: 300,
      height: 100,
      roles: ['x', 'y'],
      roleScales: { x: scale, y: scale },
      targets: [
        { key: '0', instance: { kind: 'single' }, roleValues: [0, 10], mappedValues: [50, 10] },
        { key: '1', instance: { kind: 'single' }, roleValues: [null, 10], mappedValues: null },
        { key: '2', instance: { kind: 'single' }, roleValues: [1, 20], mappedValues: [150, 20] },
        { key: '3', instance: { kind: 'single' }, roleValues: [2, 30], mappedValues: [250, 30] },
      ],
    };
    const run = (operation: IRPlotJitterPositionAdjustment) =>
      jitterPositionAdjustmentDefinition
        .bind(operation, { roles: context.roles })
        .adjust(context)
        .map(result => result.mappedValues);

    const uniformSeed0 = run({ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 0.8 }, seed: 0 });
    expect(uniformSeed0).toEqual([[31.314336694777012, 10], null, [127.86176219582558, 20], [221.6961718350649, 30]]);
    expect(run({ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 0.8 }, seed: 2 ** 32 })).toEqual(
      uniformSeed0,
    );

    expect(run({ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 0.8 }, seed: 42 })).toEqual([
      [58.08830015361309, 10],
      null,
      [178.1972634792328, 20],
      [263.57872331514955, 30],
    ]);

    expect(
      run({
        kind: 'jitter',
        role: 'x',
        span: { kind: 'ratio', value: 0.8 },
        distribution: { kind: 'normal', sigma: 0.5 },
        seed: 11,
      }),
    ).toEqual([[50.55452645756304, 10], null, [155.2327332366258, 20], [254.34819514863193, 30]]);

    expect(
      run({
        kind: 'jitter',
        role: 'x',
        span: { kind: 'ratio', value: 0.8 },
        distribution: { kind: 'normal', sigma: 0.25 },
        seed: 23,
      }),
    ).toEqual([[36.759812692180276, 10], null, [153.37430312298238, 20], [244.91302174516022, 30]]);
  });

  it('对离散角色中心周围的有界法向抖动进行采样', () => {
    const sampleRows = Array.from({ length: 128 }, (_, index) => ({
      category: index % 2 === 0 ? 'A' : 'B',
      value: index,
    }));
    const normalSpec = specOf([
      {
        kind: 'jitter',
        role: 'x',
        span: { kind: 'ratio', value: 1 },
        distribution: { kind: 'normal' },
        seed: 11,
      },
    ]);
    const uniformSpec = specOf([
      {
        kind: 'jitter',
        role: 'x',
        span: { kind: 'ratio', value: 1 },
        distribution: { kind: 'uniform' },
        seed: 11,
      },
    ]);
    const normal = positionsOf(normalSpec, {}, sampleRows);
    const repeated = positionsOf(normalSpec, {}, sampleRows);
    const uniform = positionsOf(uniformSpec, {}, sampleRows);
    const frame = defaultFrameOf(normalSpec, sampleRows);
    const xScale = frame.roles.x.scale;

    expect(xScale).toBeDefined();

    const centers = sampleRows.map(row => xScale?.coordinate(row.category) ?? Number.NaN);
    const normalOffsets = normal.map((position, index) => position[0] - centers[index]);
    const uniformOffsets = uniform.map((position, index) => position[0] - centers[index]);
    const halfStep = (xScale?.step ?? 0) / 2;
    const centralNormal = normalOffsets.filter(offset => Math.abs(offset) <= halfStep * 0.25).length;
    const centralUniform = uniformOffsets.filter(offset => Math.abs(offset) <= halfStep * 0.25).length;

    expect(normal).toEqual(repeated);
    expect(normal).not.toEqual(uniform);
    expect(normalOffsets.every(offset => Math.abs(offset) <= halfStep + 1e-8)).toBe(true);
    expect(centralNormal).toBeGreaterThan(centralUniform);
  });

  it('使用 sigma 更改正常扩展，而不更改抖动包络', () => {
    const narrow = specOf([
      {
        kind: 'jitter',
        role: 'x',
        span: { kind: 'ratio', value: 1 },
        distribution: { kind: 'normal', sigma: 0.25 },
        seed: 23,
      },
    ]);
    const wide = specOf([
      {
        kind: 'jitter',
        role: 'x',
        span: { kind: 'ratio', value: 1 },
        distribution: { kind: 'normal', sigma: 1 },
        seed: 23,
      },
    ]);

    expect(positionsOf(narrow)).not.toEqual(positionsOf(wide));
    expect(defaultFrameOf(narrow).roles.x.scale?.range()).toEqual(defaultFrameOf(wide).roles.x.scale?.range());
  });

  it.each(['uniform', 'normal'] as const)('当空目标占据较早随机槽时保持后续 %s 抖动样本稳定', distribution => {
    const spec = specOf([
      {
        kind: 'jitter',
        role: 'x',
        span: { kind: 'ratio', value: 0.8 },
        ...(distribution === 'normal' ? { distribution: { kind: 'normal' } } : {}),
        seed: 17,
      },
    ]);
    const rowsWithNullTarget = [
      { category: 'A', value: 1 },
      { category: null, value: 2 },
      { category: 'B', value: 3 },
    ];
    const rowsWithValidPlaceholder = [
      { category: 'A', value: 1 },
      { category: 'A', value: 2 },
      { category: 'B', value: 3 },
    ];
    const withNull = positionsOf(spec, {}, rowsWithNullTarget);
    const withPlaceholder = positionsOf(spec, {}, rowsWithValidPlaceholder);

    expect(withNull).toHaveLength(2);
    expect(withNull[1]).toEqual(withPlaceholder[2]);
  });

  it('投影后运行自定义屏幕空间初始值设定项', () => {
    const NudgeSchema = strictObject({ kind: literal('screen-nudge'), dx: number() });
    type Nudge = { kind: 'screen-nudge'; dx: number };
    const definition: ScreenPositionAdjustmentDefinition<Nudge> = {
      kind: 'screen-nudge',
      space: 'screen',
      schema: NudgeSchema,
      bind: operation => ({
        adjust: context =>
          context.targets.map(target => ({
            key: target.key,
            position: target.position === null ? null : [target.position[0] + operation.dx, target.position[1]],
          })),
      }),
    };
    const base = positionsOf(specOf());
    const shifted = positionsOf(specOf([{ kind: 'screen-nudge', dx: 7 }]), {
      definitions: { positionAdjustments: [definition] },
    });

    expect(shifted).toEqual(base.map(([x, y]) => [x + 7, y]));
  });

  it('拒绝屏幕初始化程序中重新排序的目标和更改的目标键', () => {
    const ReorderSchema = strictObject({ kind: literal('screen-reorder') });
    const reorder: ScreenPositionAdjustmentDefinition<{ kind: 'screen-reorder' }> = {
      kind: 'screen-reorder',
      space: 'screen',
      schema: ReorderSchema,
      bind: () => ({
        adjust: context =>
          [...context.targets].reverse().map(target => ({ key: target.key, position: target.position })),
      }),
    };
    const RekeySchema = strictObject({ kind: literal('screen-rekey') });
    const rekey: ScreenPositionAdjustmentDefinition<{ kind: 'screen-rekey' }> = {
      kind: 'screen-rekey',
      space: 'screen',
      schema: RekeySchema,
      bind: () => ({
        adjust: context =>
          context.targets.map((target, index) => ({
            key: index === 0 ? `${target.key}.changed` : target.key,
            position: target.position,
          })),
      }),
    };

    expect(() =>
      positionsOf(specOf([{ kind: 'screen-reorder' }]), { definitions: { positionAdjustments: [reorder] } }),
    ).toThrow(/preserve placement target order and keys/);
    expect(() =>
      positionsOf(specOf([{ kind: 'screen-rekey' }]), { definitions: { positionAdjustments: [rekey] } }),
    ).toThrow(/preserve placement target order and keys/);
  });

  it('拒绝空更改、非有限位置和非 2D 屏幕结果', () => {
    const NullSchema = strictObject({ kind: literal('screen-fill-null') });
    const fillNull: ScreenPositionAdjustmentDefinition<{ kind: 'screen-fill-null' }> = {
      kind: 'screen-fill-null',
      space: 'screen',
      schema: NullSchema,
      bind: () => ({
        adjust: context => context.targets.map(target => ({ key: target.key, position: target.position ?? [0, 0] })),
      }),
    };
    const NanSchema = strictObject({ kind: literal('screen-nan') });
    const nan: ScreenPositionAdjustmentDefinition<{ kind: 'screen-nan' }> = {
      kind: 'screen-nan',
      space: 'screen',
      schema: NanSchema,
      bind: () => ({
        adjust: context =>
          context.targets.map(target => ({
            key: target.key,
            position: target.position === null ? null : [Number.NaN, target.position[1]],
          })),
      }),
    };
    const ThreeDimensionsSchema = strictObject({ kind: literal('screen-three-dimensions') });
    const threeDimensions: ScreenPositionAdjustmentDefinition<{ kind: 'screen-three-dimensions' }> = {
      kind: 'screen-three-dimensions',
      space: 'screen',
      schema: ThreeDimensionsSchema,
      bind: () => ({
        adjust: context =>
          context.targets.map(target => {
            if (target.position === null) return { key: target.key, position: null };

            const position: [number, number] = [target.position[0], target.position[1]];
            position.push(0);

            return { key: target.key, position };
          }),
      }),
    };
    const rowsWithNullTarget = [
      { category: 'A', value: 1 },
      { category: null, value: 2 },
      { category: 'B', value: 3 },
    ];

    expect(() =>
      positionsOf(
        specOf([{ kind: 'screen-fill-null' }]),
        { definitions: { positionAdjustments: [fillNull] } },
        rowsWithNullTarget,
      ),
    ).toThrow(/preserve null placement targets/);
    expect(() =>
      positionsOf(specOf([{ kind: 'screen-nan' }]), { definitions: { positionAdjustments: [nan] } }),
    ).toThrow(/finite values with stable dimensions/);
    expect(() =>
      positionsOf(specOf([{ kind: 'screen-three-dimensions' }]), {
        definitions: { positionAdjustments: [threeDimensions] },
      }),
    ).toThrow(/finite values with stable dimensions/);
  });

  it('保持笛卡尔轴边界固定，同时包含数字抖动', () => {
    const makeSpec = (span: number) =>
      PlotSchema.parse({
        ...specOf([{ kind: 'jitter', role: 'x', span, seed: 7 }]),
        guides: [
          { type: 'axis', dimension: 'x' },
          { type: 'axis', dimension: 'y', grid: true },
        ],
      });
    const axisLinesOf = (scope: IRScope): Array<unknown> =>
      scope.children.flatMap(child => {
        if ('namespace' in child || child.type !== 'scope') return [];
        if (child.meta?.layer === 'axis') {
          const path = child.children.find(item => item.type === 'path');
          return path === undefined ? [] : [path];
        }
        return axisLinesOf(child);
      });
    const jitterRows = Array.from({ length: 18 }, (_, index) => ({
      category: String.fromCharCode(65 + Math.floor(index / 3)),
      value: index + 1,
    }));
    const baseline = loweredOf(makeSpec(0), { layout: { width: 400, height: 360 }, provenance: true }, jitterRows);
    const jittered = loweredOf(makeSpec(120), { layout: { width: 400, height: 360 }, provenance: true }, jitterRows);
    const baselineAxes = axisLinesOf(baseline.child as IRScope);
    expect(baselineAxes).toHaveLength(2);
    expect(axisLinesOf(jittered.child as IRScope)).toEqual(baselineAxes);
    const boundary = framesOf(baseline.plan)[0].roles.x.scale?.range();
    expect(boundary).toBeDefined();
    const markNodesOf = (scope: IRScope): Array<IRNode> =>
      scope.children.flatMap(child => {
        if ('namespace' in child || child.type !== 'scope') return [];
        return child.meta?.layer === 'mark'
          ? child.children.filter((item): item is IRNode => !('namespace' in item) && item.type === 'node')
          : markNodesOf(child);
      });
    const nodes = markNodesOf(jittered.child as IRScope);
    expect(nodes).toHaveLength(jitterRows.length);
    for (const node of nodes) {
      const [x] = node.position as [number, number];
      expect(x - 5).toBeGreaterThanOrEqual(Math.min(...boundary!));
      expect(x + 5).toBeLessThanOrEqual(Math.max(...boundary!));
    }
  });

  it('在笛卡尔边缘保留离散抖动半步加上字形和描边范围', () => {
    const spec = PlotSchema.parse({
      ...specOf([{ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 1 }, seed: 3 }]),
      marks: [
        {
          ...specOf().marks[0],
          properties: {
            size: 10,
            strokeWidth: 4,
            placement: { adjustments: [{ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 1 }, seed: 3 }] },
          },
        },
      ],
    });
    const frame = defaultFrameOf(spec);

    expect(frame.roles.x.scale?.range()).toEqual([12, 188]);
    expect(frame.roles.x.scale?.step).toBe(88);
  });

  it('保留反向范围，同时包含数字角色空间抖动', () => {
    const spec = specOf([{ kind: 'jitter', role: 'y', span: 20, seed: 1 }]);
    const frame = defaultFrameOf(spec);

    expect(frame.roles.y?.scale?.range()).toEqual([85, 15]);
  });

  it('失败而不是重写显式连续范围以进行遏制', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 1], range: [20, 180], domainPadding: 0 },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: {
            size: 10,
            strokeWidth: 2,
            placement: { adjustments: [{ kind: 'jitter', role: 'x', span: 20, seed: 1 }] },
          },
        },
      ],
    });

    expect(() =>
      defaultFrameOf(spec, [
        { x: 0, y: 1 },
        { x: 1, y: 2 },
      ]),
    ).toThrow(/explicit range.*containment/i);
  });

  it('在 Plot 所属模块边界处包装自定义角色空间遏制失败', () => {
    const MeasureFailureSchema = strictObject({ kind: literal('measure-failure') });
    const measureFailure: RolePositionAdjustmentDefinition<{ kind: 'measure-failure' }> = {
      kind: 'measure-failure',
      space: 'role',
      schema: MeasureFailureSchema,
      bind: () => ({
        measure: () => {
          throw new Error('measure boom');
        },
        adjust: context => context.targets.map(target => ({ key: target.key, mappedValues: target.mappedValues })),
      }),
    };

    expect(() =>
      positionsOf(specOf([{ kind: 'measure-failure' }]), { definitions: { positionAdjustments: [measureFailure] } }),
    ).toThrow('plot: position adjustment "measure-failure" containment failed');
  });

  it('沿相邻多边形边投影离散弦角调整', () => {
    const FixedAngleSchema = strictObject({ kind: literal('fixed-angle'), offset: number() });
    type FixedAngle = { kind: 'fixed-angle'; offset: number };
    const fixedAngle = {
      kind: 'fixed-angle',
      space: 'role',
      schema: FixedAngleSchema,
      bind: operation => ({
        adjust: context =>
          context.targets.map(target => ({
            key: target.key,
            mappedValues:
              target.mappedValues === null
                ? null
                : [target.mappedValues[0] + operation.offset, ...target.mappedValues.slice(1)],
          })),
      }),
    } satisfies RolePositionAdjustmentDefinition<FixedAngle>;
    const polarRows = [
      { category: 'A', value: 10 },
      { category: 'B', value: 10 },
      { category: 'C', value: 10 },
      { category: 'D', value: 10 },
    ];
    const polarSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'point', name: 'angle' },
        { type: 'linear', name: 'radius', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'angle', y: 'radius' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } },
          properties: { placement: { adjustments: [{ kind: 'fixed-angle', offset: 22.5 }] } },
        },
      ],
    });
    const base = positionsOf(
      PlotSchema.parse({
        ...polarSpec,
        marks: [{ type: 'point', encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } } }],
      }),
      { layout: { width: 200, height: 200 } },
      polarRows,
    );
    const shifted = positionsOf(
      polarSpec,
      { layout: { width: 200, height: 200 }, definitions: { positionAdjustments: [fixedAngle] } },
      polarRows,
    );

    expect(shifted[0][0]).toBeCloseTo(base[0][0] * 0.75 + base[1][0] * 0.25, 6);
    expect(shifted[0][1]).toBeCloseTo(base[0][1] * 0.75 + base[1][1] * 0.25, 6);
  });

  it('在位移跟随半径的圆弧上保持显式极角调整', () => {
    const FixedPolarAngleSchema = strictObject({ kind: literal('fixed-polar-angle'), offset: number() });
    type FixedPolarAngle = { kind: 'fixed-polar-angle'; offset: number };
    const fixedPolarAngle = {
      kind: 'fixed-polar-angle',
      space: 'role',
      schema: FixedPolarAngleSchema,
      bind: operation => ({
        adjust: context =>
          context.targets.map(target => ({
            key: target.key,
            mappedValues:
              target.mappedValues === null
                ? null
                : [target.mappedValues[0] + operation.offset, ...target.mappedValues.slice(1)],
          })),
      }),
    } satisfies RolePositionAdjustmentDefinition<FixedPolarAngle>;
    const polarRows = [
      { category: 'A', value: 5 },
      { category: 'A', value: 10 },
      { category: 'B', value: 10 },
      { category: 'C', value: 10 },
      { category: 'D', value: 10 },
    ];
    const polarSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'point', name: 'angle' },
        { type: 'linear', name: 'radius', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'angle', y: 'radius', interpolation: 'polar' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } },
          properties: { placement: { adjustments: [{ kind: 'fixed-polar-angle', offset: 22.5 }] } },
        },
      ],
    });
    const base = positionsOf(
      PlotSchema.parse({
        ...polarSpec,
        marks: [{ type: 'point', encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } } }],
      }),
      { layout: { width: 200, height: 200 } },
      polarRows,
    );
    const shifted = positionsOf(
      polarSpec,
      { layout: { width: 200, height: 200 }, definitions: { positionAdjustments: [fixedPolarAngle] } },
      polarRows,
    );
    const displacement = (index: number): number =>
      Math.hypot(shifted[index][0] - base[index][0], shifted[index][1] - base[index][1]);

    expect(displacement(1)).toBeCloseTo(displacement(0) * 2, 6);
  });

  it('即使路径插值是弦插值，也可以在精确的极投影上保持连续的角度值', () => {
    const FixedContinuousAngleSchema = strictObject({ kind: literal('fixed-continuous-angle'), offset: number() });
    type FixedContinuousAngle = { kind: 'fixed-continuous-angle'; offset: number };
    const fixedContinuousAngle = {
      kind: 'fixed-continuous-angle',
      space: 'role',
      schema: FixedContinuousAngleSchema,
      bind: operation => ({
        adjust: context =>
          context.targets.map(target => ({
            key: target.key,
            mappedValues:
              target.mappedValues === null
                ? null
                : [target.mappedValues[0] + operation.offset, ...target.mappedValues.slice(1)],
          })),
      }),
    } satisfies RolePositionAdjustmentDefinition<FixedContinuousAngle>;
    const continuousRows = [
      { angle: 0, value: 0 },
      { angle: 45, value: 10 },
    ];
    const continuousSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'angle', domain: [0, 360], domainPadding: 0 },
        { type: 'linear', name: 'radius', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'angle', y: 'radius', interpolation: 'chord' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'angle' }, y: { field: 'value' } } },
          properties: { placement: { adjustments: [{ kind: 'fixed-continuous-angle', offset: 22.5 }] } },
        },
      ],
    });
    const base = positionsOf(
      PlotSchema.parse({
        ...continuousSpec,
        marks: [{ type: 'point', encodings: { position: { x: { field: 'angle' }, y: { field: 'value' } } } }],
      }),
      { layout: { width: 200, height: 200 } },
      continuousRows,
    );
    const shifted = positionsOf(
      continuousSpec,
      { layout: { width: 200, height: 200 }, definitions: { positionAdjustments: [fixedContinuousAngle] } },
      continuousRows,
    );
    const distanceFromCenter = (position: [number, number]): number =>
      Math.hypot(position[0] - base[0][0], position[1] - base[0][1]);

    expect(distanceFromCenter(shifted[1])).toBeCloseTo(distanceFromCenter(base[1]), 6);
  });

  it('不会为完全极坐标扫描创建接缝，并且在不可能进行部分扫描字形遏制时会失败', () => {
    const polarSpec = (endAngle: number): IRPlot =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'point', name: 'angle' },
          { type: 'linear', name: 'radius', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'polar2D', x: 'angle', y: 'radius', endAngle },
        marks: [
          {
            type: 'point',
            encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } },
            properties: {
              placement: { adjustments: [{ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 1 } }] },
            },
          },
        ],
      });

    expect(defaultFrameOf(polarSpec(360), [{ category: 'A', value: 10 }]).roles.x.scale?.range()).toEqual([0, 360]);
    expect(() => defaultFrameOf(polarSpec(180), [{ category: 'A', value: 0 }])).toThrow(/cannot contain glyph extent/);
  });

  it('使用相同的两阶段投影协定来实现可放置的自定义坐标', () => {
    const customCoordinate = defineCoordinate({
      type: 'placement-line',
      schema: strictObject({ type: literal('placement-line') }),
      roles: ['x'],
      layout: (_operation, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width] },
      }),
      createFrame: (_operation, _layout, context) => {
        const scale = context.scales.x!;
        const mapRoles = (roleValues: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
          const x = scale.coordinate(roleValues[0]);
          return Number.isFinite(x) ? [x] : null;
        };
        const projectPoint = (mappedValues: ReadonlyArray<number>): [number, number] | null =>
          Number.isFinite(mappedValues[0]) ? [mappedValues[0], 20] : null;
        return createCoordinateFrame(
          'placement-line',
          {
            x: {
              scale,
              cyclic: false,
              boundaryNormalAt: () => [1, 0],
              screenExtentToRoleUnits: (_mappedValues, extent) => extent,
            },
          },
          {
            mapRoles,
            projectPoint,
          },
        );
      },
    });
    const customSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'point', name: 'x' }],
      coordinate: { type: 'placement-line' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'category' } } },
          properties: { placement: { adjustments: [{ kind: 'jitter', span: { kind: 'ratio', value: 1 }, seed: 2 }] } },
        },
      ],
    });

    expect(
      positionsOf(customSpec, { definitions: { coordinates: [customCoordinate] } }).some(
        position => position[1] === 20,
      ),
    ).toBe(true);
  });

  it('内置坐标帧的两阶段映射与投影产出有限坐标', () => {
    const cartesianFrame = defaultFrameOf(specOf());
    const cartesianRoles = ['A', 2] as const;
    const cartesianMapped = cartesianFrame.mapRoles(cartesianRoles);

    expect(cartesianMapped).not.toBeNull();
    expect(cartesianFrame.projectPoint(cartesianMapped!)).toEqual(cartesianMapped);

    const polarSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'point', name: 'angle' },
        { type: 'linear', name: 'radius', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'polar2D', x: 'angle', y: 'radius' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } } }],
    });
    const polarFrame = defaultFrameOf(polarSpec, [
      { category: 'A', value: 2 },
      { category: 'B', value: 8 },
    ]);
    const polarRoles = ['B', 8] as const;
    const polarMapped = polarFrame.mapRoles(polarRoles);

    expect(polarMapped).not.toBeNull();
    expect(polarFrame.projectPoint(polarMapped!)).not.toBeNull();
  });

  it('当自定义坐标缺少用于放置的角色比例尺时，会明确报错', () => {
    const LegacyCoordinateSchema = strictObject({ type: literal('legacy-projection') });
    const legacyCoordinate = defineCoordinate({
      type: 'legacy-projection',
      schema: LegacyCoordinateSchema,
      roles: ['x'],
      layout: (_operation, context) => ({
        plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
        ranges: { x: [0, context.size.width] },
      }),
      createFrame: (_operation, _layout, context) => {
        const scale = context.scales.x!;
        return createCoordinateFrame(
          'legacy-projection',
          { x: {} },
          {
            mapRoles: roleValues => {
              const x = scale.coordinate(roleValues[0]);
              return Number.isFinite(x) ? [x] : null;
            },
            projectPoint: ([x]) => (Number.isFinite(x) ? [x, 10] : null),
          },
        );
      },
    });
    const NoopSchema = strictObject({ kind: literal('screen-noop') });
    const noop: ScreenPositionAdjustmentDefinition<{ kind: 'screen-noop' }> = {
      kind: 'screen-noop',
      space: 'screen',
      schema: NoopSchema,
      bind: () => ({
        adjust: context => context.targets.map(target => ({ key: target.key, position: target.position })),
      }),
    };
    const customSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [{ type: 'point', name: 'x' }],
      coordinate: { type: 'legacy-projection' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'category' } } },
          properties: { placement: { adjustments: [{ kind: 'screen-noop' }] } },
        },
      ],
    });

    expect(() =>
      positionsOf(customSpec, { definitions: { coordinates: [legacyCoordinate], positionAdjustments: [noop] } }),
    ).toThrow(/does not expose frame\.roles\.<role>\.scale/);
  });

  it('按单角色能力校验 containment：循环角色无需边界度量，非循环角色缺 boundaryNormalAt 时 fail-loud', () => {
    const makeCoord = (type: string, cyclic: boolean) =>
      defineCoordinate({
        type,
        schema: strictObject({ type: literal(type) }),
        roles: ['x'],
        layout: (_operation, context) => ({
          plotArea: { x: 0, y: 0, width: context.size.width, height: context.size.height },
          ranges: { x: [0, context.size.width] },
        }),
        createFrame: (_operation, _layout, context) => {
          const scale = context.scales.x!;
          return createCoordinateFrame(
            type,
            { x: { scale, cyclic } },
            {
              mapRoles: roleValues => {
                const x = scale.coordinate(roleValues[0]);
                return Number.isFinite(x) ? [x] : null;
              },
              projectPoint: ([x]) => (Number.isFinite(x) ? [x, 20] : null),
            },
          );
        },
      });
    const specFor = (type: string) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [{ type: 'point', name: 'x' }],
        coordinate: { type },
        marks: [
          {
            type: 'point',
            encodings: { position: { x: { field: 'category' } } },
            properties: {
              placement: { adjustments: [{ kind: 'jitter', span: { kind: 'ratio', value: 0.5 }, seed: 1 }] },
            },
          },
        ],
      });

    expect(
      positionsOf(specFor('cyclic-only'), { definitions: { coordinates: [makeCoord('cyclic-only', true)] } }).length,
    ).toBeGreaterThan(0);
    expect(() =>
      positionsOf(specFor('non-cyclic-missing-boundary'), {
        definitions: { coordinates: [makeCoord('non-cyclic-missing-boundary', false)] },
      }),
    ).toThrow(/cannot measure position adjustment containment/);
  });

  it('独立解决每个面面板的抖动', () => {
    const facetRows = [
      { panel: 'left', category: 'A', value: 1 },
      { panel: 'left', category: 'B', value: 2 },
      { panel: 'right', category: 'A', value: 1 },
      { panel: 'right', category: 'B', value: 2 },
    ];
    const facetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'point', name: 'x' },
        { type: 'linear', name: 'y', domainPadding: 0 },
      ],
      view: {
        defaultView: 'root',
        arrangements: [
          {
            kind: 'facet',
            id: 'panels',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            view: 'root',
            column: { field: 'panel' },
          },
        ],
      },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'category' }, y: { field: 'value' } } },
          properties: {
            size: 10,
            placement: {
              adjustments: [{ kind: 'jitter', role: 'x', span: { kind: 'ratio', value: 1 }, seed: 9 }],
            },
          },
        },
      ],
    });
    const positions = positionsOf(facetSpec, {}, facetRows);

    expect(positions).toHaveLength(4);
    expect(positions[0]).toEqual(positions[2]);
    expect(positions[1]).toEqual(positions[3]);
  });

  it('定位器读取最终调整后的点位置，而不回放初始化程序', () => {
    const CountedSchema = strictObject({ kind: literal('counted-screen-nudge'), dx: number() });
    let initializeCount = 0;
    const countedNudge: ScreenPositionAdjustmentDefinition<{ kind: 'counted-screen-nudge'; dx: number }> = {
      kind: 'counted-screen-nudge',
      space: 'screen',
      schema: CountedSchema,
      bind: operation => ({
        adjust: context => {
          initializeCount += 1;
          return context.targets.map(target => ({
            key: target.key,
            position: target.position === null ? null : [target.position[0] + operation.dx, target.position[1]],
          }));
        },
      }),
    };
    const base = positionsOf(specOf());
    const adjustedSpec = specOf([{ kind: 'counted-screen-nudge', dx: 6 }]);
    const locator = createPlotLocator(
      adjustedSpec,
      { d: rows },
      { layout: { width: 200, height: 100 }, definitions: { positionAdjustments: [countedNudge] }, environment: {} },
    );

    expect(locator.datum(0)?.position).toEqual([base[0][0] + 6, base[0][1]]);
    expect(locator.datum(1)?.position).toEqual([base[1][0] + 6, base[1][1]]);
    expect(locator.datum(0)?.position).toEqual([base[0][0] + 6, base[0][1]]);
    expect(initializeCount).toBe(1);
  });

  it('由于未知类型、不明确的角色和非法初始化输出而明确报错', () => {
    expect(() => positionsOf(specOf([{ kind: 'missing' }]))).toThrow(/not registered/);
    expect(() => positionsOf(specOf([{ kind: 'jitter', role: 'z', span: 10 }]))).toThrow(
      /not provided by the coordinate frame/,
    );

    const BadSchema = strictObject({ kind: literal('bad-output') });
    const bad: ScreenPositionAdjustmentDefinition<{ kind: 'bad-output' }> = {
      kind: 'bad-output',
      space: 'screen',
      schema: BadSchema,
      bind: () => ({ adjust: () => [] }),
    };

    expect(() =>
      positionsOf(specOf([{ kind: 'bad-output' }]), { definitions: { positionAdjustments: [bad] } }),
    ).toThrow(/preserve placement target count/);
  });

  it('拒绝稀疏或 undefined 的初始值设定项，并显示诊断 Plot 错误', () => {
    const SparseSchema = strictObject({ kind: literal('sparse-screen') });
    const sparse: ScreenPositionAdjustmentDefinition<{ kind: 'sparse-screen' }> = {
      kind: 'sparse-screen',
      space: 'screen',
      schema: SparseSchema,
      bind: () => ({ adjust: context => new Array(context.targets.length) }),
    };
    const UndefinedSchema = strictObject({ kind: literal('undefined-screen') });
    const undefinedEntry: ScreenPositionAdjustmentDefinition<{ kind: 'undefined-screen' }> = {
      kind: 'undefined-screen',
      space: 'screen',
      schema: UndefinedSchema,
      bind: () => ({ adjust: context => new Array(context.targets.length).fill(undefined) }),
    };

    expect(() =>
      positionsOf(specOf([{ kind: 'sparse-screen' }]), { definitions: { positionAdjustments: [sparse] } }),
    ).toThrow(/preserve placement target order and keys/);
    expect(() =>
      positionsOf(specOf([{ kind: 'undefined-screen' }]), { definitions: { positionAdjustments: [undefinedEntry] } }),
    ).toThrow(/preserve placement target order and keys/);
  });

  it('含 { edge } 固定位置的 point 仍参与 jitter containment', () => {
    const spec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'cat' }, y: { edge: 'start' } } },
          properties: {
            size: 6,
            autoPadding: false,
            placement: { adjustments: [{ kind: 'jitter', role: 'y', span: 12, seed: 1 }] },
          },
        },
      ],
    });
    const lowered = lowerPlotCandidate(
      spec,
      { d: [{ cat: 'A' }, { cat: 'A' }, { cat: 'B' }] },
      { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
    );
    const layer = (lowered.child as IRScope).children[0] as IRScope;
    const nodes = layer.children as Array<IRNode>;
    expect(nodes).toHaveLength(3);
    expect(nodes.every(node => Array.isArray(node.position) && node.position[1] <= 200 - 6 + 1e-6)).toBe(true);
  });

  it('convergeScopedFrames 组合 domainPadding 与 containment 保持收敛，且 12 轮不收敛时精确报错', () => {
    // 1. 同时存在 domainPadding（autoPadding）与 role-space jitter containment 时稳定收敛且不越界
    const combinedSpec = PlotSchema.parse({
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
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: {
            size: 12,
            autoPadding: 'point-aware',
            placement: { adjustments: [{ kind: 'jitter', role: 'x', span: 16, seed: 5 }] },
          },
        },
      ],
    });
    const combinedLowered = lowerPlotCandidate(
      combinedSpec,
      {
        d: [
          { x: 0, y: 0 },
          { x: 0, y: 10 },
          { x: 10, y: 0 },
          { x: 10, y: 10 },
        ],
      },
      { layout: { width: 300, height: 200 }, textMeasurer: measureLabel },
    );
    const combinedFrame = framesOf(combinedLowered.plan)[0];
    const combinedRange = combinedFrame.roles.x.scale?.range();
    expect(combinedRange).toBeDefined();
    expect(combinedRange![0]).toBeGreaterThan(0);
    expect(combinedRange![1]).toBeLessThan(300);

    // 2. 12 轮内每轮均递增边距的自定义 containment：无 markPadding 时报 containment 不收敛，含 markPadding 时报 domainPadding 共享布局不收敛
    let passCount = 0;
    const DivergingSchema = strictObject({ kind: literal('diverging-contain') });
    const divergingContain: RolePositionAdjustmentDefinition<{ kind: 'diverging-contain' }> = {
      kind: 'diverging-contain',
      space: 'role',
      schema: DivergingSchema,
      bind: () => ({
        measure: () => {
          passCount += 1;
          const pad = passCount * 2;
          return { space: 'role', byRole: { y: { lower: pad, upper: pad } } };
        },
        adjust: context => context.targets.map(target => ({ key: target.key, mappedValues: target.mappedValues })),
      }),
    };

    const noAutoPadSpec = PlotSchema.parse({
      ...specOf([{ kind: 'diverging-contain' }]),
      marks: [
        {
          ...specOf([{ kind: 'diverging-contain' }]).marks[0],
          properties: { autoPadding: false, placement: { adjustments: [{ kind: 'diverging-contain' }] } },
        },
      ],
    });
    expect(() =>
      positionsOf(noAutoPadSpec, {
        definitions: { positionAdjustments: [divergingContain] },
      }),
    ).toThrow(/containment did not converge/);
    expect(passCount).toBe(12);

    passCount = 0;
    expect(() =>
      positionsOf(specOf([{ kind: 'diverging-contain' }]), {
        definitions: { positionAdjustments: [divergingContain] },
      }),
    ).toThrow(/mark domainPadding shared layout did not converge/);
    expect(passCount).toBe(12);
  });

  it('jitter 延迟角色推断覆盖 0/1/多离散候选，且同一绑定句柄随动态 step 变化实时更新包络与位移', () => {
    const makeScale = (step: number): PositionScale => ({
      coordinate: value => Number(value),
      domain: () => [0, 1],
      bandwidth: step,
      step,
      ticks: () => ({ values: [0, 1], labels: ['0', '1'] }),
      range: () => [0, 200],
    });
    const targets = [{ key: '0', instance: { kind: 'single' as const }, roleValues: [0, 0], mappedValues: [100, 50] }];
    const bound = jitterPositionAdjustmentDefinition.bind(
      { kind: 'jitter', span: { kind: 'ratio', value: 0.5 }, seed: 7 },
      { roles: ['x', 'y'] },
    );

    // 0 个离散候选 -> 报错
    expect(() =>
      bound.measure?.({
        roles: ['x', 'y'],
        roleScales: { x: makeScale(0), y: makeScale(0) },
        targets,
        width: 200,
        height: 100,
      }),
    ).toThrow(/requires exactly one discrete coordinate role, found 0/);

    // 2 个离散候选 -> 报错
    expect(() =>
      bound.measure?.({
        roles: ['x', 'y'],
        roleScales: { x: makeScale(40), y: makeScale(40) },
        targets,
        width: 200,
        height: 100,
      }),
    ).toThrow(/requires exactly one discrete coordinate role, found 2/);

    // 恰好 1 个离散候选 -> 动态跟随 step=40 与 step=80 实时更新包络与位移，并保持确定性重放
    const env40 = bound.measure?.({
      roles: ['x', 'y'],
      roleScales: { x: makeScale(40), y: makeScale(0) },
      targets,
      width: 200,
      height: 100,
    });
    const env80 = bound.measure?.({
      roles: ['x', 'y'],
      roleScales: { x: makeScale(80), y: makeScale(0) },
      targets,
      width: 200,
      height: 100,
    });
    expect(env40).toEqual({ space: 'role', byRole: { x: { lower: 10, upper: 10 } } });
    expect(env80).toEqual({ space: 'role', byRole: { x: { lower: 20, upper: 20 } } });

    const adj40a = bound.adjust({
      roles: ['x', 'y'],
      roleScales: { x: makeScale(40), y: makeScale(0) },
      targets,
      width: 200,
      height: 100,
    });
    const adj40b = bound.adjust({
      roles: ['x', 'y'],
      roleScales: { x: makeScale(40), y: makeScale(0) },
      targets,
      width: 200,
      height: 100,
    });
    const adj80 = bound.adjust({
      roles: ['x', 'y'],
      roleScales: { x: makeScale(80), y: makeScale(0) },
      targets,
      width: 200,
      height: 100,
    });
    expect(adj40a).toEqual(adj40b);
    const offset40 = (adj40a[0].mappedValues?.[0] ?? 0) - 100;
    const offset80 = (adj80[0].mappedValues?.[0] ?? 0) - 100;
    expect(offset80).toBeCloseTo(offset40 * 2, 10);

    // 显式角色缺失于 roleScales 时延迟报错
    const explicitMissing = jitterPositionAdjustmentDefinition.bind(
      { kind: 'jitter', role: 'x' },
      { roles: ['x', 'y'] },
    );
    expect(() =>
      explicitMissing.adjust({ roles: ['x', 'y'], roleScales: { y: makeScale(40) }, targets, width: 200, height: 100 }),
    ).toThrow(/does not expose a position scale/);
  });

  it('T21: Facet 外层 markPadding 与内层 placement containment 嵌套收敛及超限报错', () => {
    const facetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y', domain: [0, 10] },
      ],
      view: {
        defaultView: 'main',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            view: 'main',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            column: { field: 'panel', order: ['P1', 'P2'] },
          },
        ],
      },
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'cat' }, y: { field: 'v' } } },
          properties: {
            size: 6,
            placement: { adjustments: [{ kind: 'jitter', seed: 11, span: { kind: 'ratio', value: 0.4 } }] },
          },
        },
      ],
    });
    const facetRows = [
      { panel: 'P1', cat: 'A', v: 0 },
      { panel: 'P1', cat: 'A', v: 10 },
      { panel: 'P2', cat: 'A', v: 2 },
      { panel: 'P2', cat: 'B', v: 9 },
    ];
    const converged = lowerPlotCandidate(
      facetSpec,
      { d: facetRows },
      { layout: { width: 420, height: 220 }, textMeasurer: measureLabel },
    );
    expect(frameByScopeOf(converged.plan).size).toBe(2);

    // 内层 placement 永不收敛时严格遵循单面板 12 轮预算并 fail-loud
    let facetPassCount = 0;
    const divergingFacetContain: RolePositionAdjustmentDefinition = {
      kind: 'diverging-facet',
      space: 'role',
      schema: strictObject({ kind: literal('diverging-facet') }),
      bind: () => ({
        measure: () => {
          facetPassCount += 1;
          return { space: 'role', byRole: { y: { lower: facetPassCount, upper: facetPassCount } } };
        },
        adjust: ({ targets }) => targets.map(t => ({ key: t.key, mappedValues: t.mappedValues })),
      }),
    };
    const divergingFacetSpec = PlotSchema.parse({
      ...facetSpec,
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'cat' }, y: { field: 'v' } } },
          properties: {
            autoPadding: false,
            placement: { adjustments: [{ kind: 'diverging-facet' }] },
          },
        },
      ],
    });
    expect(() =>
      lowerPlotCandidate(
        divergingFacetSpec,
        { d: facetRows },
        {
          layout: { width: 420, height: 220 },
          definitions: { positionAdjustments: [divergingFacetContain] },
          textMeasurer: measureLabel,
        },
      ),
    ).toThrow(/containment did not converge for facet panel/);
    expect(facetPassCount).toBe(12);
  });

  it('位置调整返回稀疏数组或缺失坐标属性时抛出 RetikzPlotError 而非透传 NaN 或原生 TypeError', () => {
    const sparseScreenAdj: ScreenPositionAdjustmentDefinition = {
      kind: 'sparse-screen',
      space: 'screen',
      schema: strictObject({ kind: literal('sparse-screen') }),
      bind: () => ({
        adjust: ({ targets }) =>
          targets.map(target => ({
            key: target.key,
            position: target.position === null ? null : (new Array<number>(2) as [number, number]),
          })),
      }),
    };
    const missingPropRoleAdj: RolePositionAdjustmentDefinition = {
      kind: 'missing-prop-role',
      space: 'role',
      schema: strictObject({ kind: literal('missing-prop-role') }),
      bind: () => ({
        adjust: ({ targets }) =>
          targets.map(
            target => ({ key: target.key }) as unknown as { key: string; mappedValues: Array<number> | null },
          ),
      }),
    };

    expect(() =>
      loweredOf(specOf([{ kind: 'sparse-screen' }]), { definitions: { positionAdjustments: [sparseScreenAdj] } }),
    ).toThrow(/finite values with stable dimensions/);

    expect(() =>
      loweredOf(specOf([{ kind: 'missing-prop-role' }]), {
        definitions: { positionAdjustments: [missingPropRoleAdj] },
      }),
    ).toThrow(/finite values with stable dimensions/);
  });

  it('分面 markPadding 试算期向位置调整传入当前面板尺寸而非根画布尺寸', () => {
    const observedWidths: Array<number> = [];
    const widthObserverAdj: RolePositionAdjustmentDefinition = {
      kind: 'observe-width',
      space: 'role',
      schema: strictObject({ kind: literal('observe-width') }),
      bind: () => ({
        adjust: ({ targets, width }) => {
          observedWidths.push(width);
          return targets.map(target => ({ key: target.key, mappedValues: target.mappedValues }));
        },
      }),
    };
    const facetSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domainPadding: { kind: 'mark', marks: ['pts'] } },
        { type: 'linear', name: 'y', domainPadding: { kind: 'mark', marks: ['pts'] } },
      ],
      view: {
        defaultView: 'root',
        arrangements: [
          {
            kind: 'facet',
            id: 'f',
            view: 'root',
            coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
            column: { field: 'g' },
          },
        ],
      },
      marks: [
        {
          id: 'pts',
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { size: 8, placement: { adjustments: [{ kind: 'observe-width' }] } },
        },
      ],
    });
    lowerPlotCandidate(
      facetSpec,
      {
        d: [
          { g: 'A', x: 0, y: 0 },
          { g: 'A', x: 10, y: 10 },
          { g: 'B', x: 0, y: 0 },
          { g: 'B', x: 10, y: 10 },
        ],
      },
      {
        layout: { width: 400, height: 200 },
        definitions: { positionAdjustments: [widthObserverAdj] },
        textMeasurer: measureLabel,
      },
    );
    expect(observedWidths.length).toBeGreaterThan(0);
    // 2 列面板每列宽度应为 200，任何阶段均不应看到根画布宽度 400
    expect(observedWidths.every(width => width === 200)).toBe(true);
  });
});
