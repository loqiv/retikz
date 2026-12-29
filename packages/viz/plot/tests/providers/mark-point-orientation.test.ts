import type { IRChild, IRNode, IRScope } from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';
import { literal, strictObject } from 'zod';

import type { ScreenPositionAdjustmentDefinition } from '../../src/contract';
import { createCoordinateFrame, defineChannel, defineCoordinate } from '../../src/contract';
import { createPlotLocator } from '../../src/pipeline';
import type { PlotsLoweringOptions } from '../../src/pipeline';
import { createPlotCompositeDefinitions } from '../../src/pipeline';
import { defineMarkLower, lowerPlotCandidate } from '../../src/pipeline/lower';
import type { IRPlotPointMark } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { compileTestResult } from '../helpers/compilation';
import { measureLabel } from '../helpers/text-measurement';

const nodesOf = (child: IRChild): Array<IRNode> => {
  if (child.type === 'node') return [child as IRNode];
  if (child.type === 'scope') return (child as IRScope).children.flatMap(nodesOf);
  return [];
};

const render = (
  extra: Partial<IRPlotPointMark> = {},
  coordinate: Record<string, unknown> = { type: 'polar2D', x: 'x', y: 'y', startAngle: 0, endAngle: 360 },
  options: PlotsLoweringOptions = {},
  rows = [{ angle: 90, radius: 50, rotation: 15, text: 'A' }],
) => {
  const spec = PlotSchema.parse({
    type: 'plot',
    namespace: 'plot',
    data: { reference: 'd' },
    coordinate,
    scales: [
      { type: 'linear', name: 'x', domain: [0, 360], range: [0, 360] },
      { type: 'linear', name: 'y', domain: [0, 100], range: [0, 100] },
    ],
    marks: [
      {
        type: 'point',
        ...extra,
        encodings: { position: { x: { field: 'angle' }, y: { field: 'radius' } }, ...extra.encodings },
        properties: { autoPadding: false, ...extra.properties },
      },
    ],
    guides: [],
  });
  return nodesOf(
    lowerPlotCandidate(
      spec,
      { d: rows },
      {
        layout: { width: 300, height: 300 },
        ...options,
        textMeasurer: measureLabel,
      },
    ).child,
  );
};

describe('PointMark 坐标方向与偏移', () => {
  it('沿角向切线及正法向旋转，并叠加常量角', () => {
    expect(
      render({ properties: { orientation: { kind: 'coordinate', role: 'x', align: 'tangent' }, rotate: 15 } })[0]
        .rotate,
    ).toBeCloseTo(195);
    expect(
      render({ properties: { orientation: { kind: 'coordinate', role: 'x', align: 'normal' } } })[0].rotate,
    ).toBeCloseTo(270);
    expect(
      render({ properties: { orientation: { kind: 'coordinate', role: 'y', align: 'tangent' } } })[0].rotate,
    ).toBeCloseTo(90);
  });

  it('文本使用同一方向与字段旋转通道', () => {
    expect(
      render({
        encodings: { text: 'text', position: { x: { field: 'angle' }, y: { field: 'radius' } }, rotate: 'rotation' },
        properties: { orientation: { kind: 'coordinate', role: 'x', align: 'tangent' } },
      })[0].rotate,
    ).toBeCloseTo(195);
  });

  it('默认与显式屏幕方向等价，不额外旋转', () => {
    expect(render()).toEqual(render({ properties: { orientation: { kind: 'screen' } } }));
  });

  it('屏幕偏移只移动文本，不改变方向', () => {
    const extra: Partial<IRPlotPointMark> = {
      encodings: { text: 'text', position: { x: { field: 'angle' }, y: { field: 'radius' } } },
      properties: { orientation: { kind: 'coordinate', role: 'x', align: 'tangent' } },
    };
    const original = render(extra)[0];
    const offset = render({ ...extra, properties: { ...extra.properties, dx: 20, dy: 10 } })[0];
    expect(offset.rotate).toEqual(original.rotate);
    expect(offset.position).not.toEqual(original.position);
  });

  it('符号点图元生效 dx/dy 偏移并同步反映在定位器锚点中', () => {
    const baseSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
    });
    const shiftedSpec = PlotSchema.parse({
      ...baseSpec,
      marks: [
        {
          type: 'point',
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          properties: { dx: 12, dy: -7 },
        },
      ],
    });
    const rows = [{ x: 5, y: 5 }];
    const baseNode = nodesOf(
      lowerPlotCandidate(baseSpec, { d: rows }, { layout: { width: 300, height: 200 }, textMeasurer: measureLabel })
        .child,
    )[0];
    const shiftedNode = nodesOf(
      lowerPlotCandidate(shiftedSpec, { d: rows }, { layout: { width: 300, height: 200 }, textMeasurer: measureLabel })
        .child,
    )[0];
    const [bx, by] = baseNode.position as [number, number];
    const [sx, sy] = shiftedNode.position as [number, number];
    expect(sx).toBeCloseTo(bx + 12, 6);
    expect(sy).toBeCloseTo(by - 7, 6);
    expect(
      createPlotLocator(shiftedSpec, { d: rows }, { layout: { width: 300, height: 200 }, environment: {} }).datum(0)
        ?.position,
    ).toEqual([sx, sy]);
  });

  it('未知角色明确失败', () => {
    expect(() =>
      render({ properties: { orientation: { kind: 'coordinate', role: 'missing', align: 'tangent' } } }),
    ).toThrow(/orientation.*missing/i);
  });

  it('屏幕空间调整移动节点但保留方向参考参数', () => {
    const nudge: ScreenPositionAdjustmentDefinition<{ kind: 'nudge' }> = {
      kind: 'nudge',
      space: 'screen',
      schema: strictObject({ kind: literal('nudge') }),
      adjust: (_operation, context) =>
        context.targets.map(target => target.position && [target.position[0] + 80, target.position[1] - 25]),
    };
    const orientation = { kind: 'coordinate', role: 'y', align: 'tangent' } as const;
    const base = render({ properties: { orientation } })[0];
    const shifted = render(
      { properties: { orientation, placement: { adjustments: [{ kind: 'nudge' }] } } },
      undefined,
      {
        definitions: { positionAdjustments: [nudge] },
      },
    )[0];
    const position = base.position as [number, number];
    expect(shifted.position).toEqual([position[0] + 80, position[1] - 25]);
    expect(shifted.rotate).toEqual(base.rotate);
  });

  it('不可投影行跳过后仍使用对应目标的方向与字段角', () => {
    const nodes = render(
      {
        encodings: { rotate: 'rotation' },
        properties: {
          orientation: { kind: 'coordinate', role: 'y', align: 'tangent' },
          placement: { adjustments: [{ kind: 'jitter', role: 'x', span: 0, seed: 1 }] },
        },
      },
      undefined,
      {},
      [
        { angle: NaN, radius: 50, rotation: 0, text: 'skip' },
        { angle: 90, radius: 50, rotation: 15, text: 'A' },
        { angle: 180, radius: 50, rotation: 25, text: 'B' },
      ],
    );
    expect(nodes).toHaveLength(2);
    expect(nodes[0].rotate).toBeCloseTo(105);
    expect(nodes[1].rotate).toBeCloseTo(205);
  });

  it('角色抖动后的朝向与实际圆周位置一致', () => {
    const node = render({
      properties: {
        orientation: { kind: 'coordinate', role: 'y', align: 'tangent' },
        placement: { adjustments: [{ kind: 'jitter', role: 'x', span: 80, seed: 3 }] },
      },
    })[0];
    const original = render()[0].position as [number, number];
    const position = node.position as [number, number];
    expect(position).not.toEqual(original);
    expect(node.rotate).toBeCloseTo((Math.atan2(position[1] - 150, position[0] - 150) * 180) / Math.PI);
  });

  it('圆心角向不确定时失败，径向仍由角参数决定', () => {
    const rows = [{ angle: 90, radius: 0, rotation: 0, text: 'A' }];
    const coordinate = { type: 'polar2D', x: 'x', y: 'y', startAngle: 0, endAngle: 360, innerRadius: 0 };
    expect(() =>
      render(
        { properties: { orientation: { kind: 'coordinate', role: 'x', align: 'tangent' } } },
        coordinate,
        {},
        rows,
      ),
    ).toThrow(/orientation.*target/);
    expect(
      render(
        { properties: { orientation: { kind: 'coordinate', role: 'y', align: 'tangent' } } },
        coordinate,
        {},
        rows,
      )[0].rotate,
    ).toBeCloseTo(90);
  });

  const custom = (tangentAt?: (role: 'x' | 'y', mappedValues: ReadonlyArray<number>) => [number, number] | null) =>
    defineCoordinate({
      type: 'skew',
      schema: strictObject({ type: literal('skew') }),
      roles: ['x', 'y'],
      layout: () => ({ plotArea: { x: 0, y: 0, width: 300, height: 300 }, ranges: {} }),
      createFrame: () =>
        createCoordinateFrame(
          'skew',
          {
            x: tangentAt ? { tangentAt: mappedValues => tangentAt('x', mappedValues) } : {},
            y: tangentAt ? { tangentAt: mappedValues => tangentAt('y', mappedValues) } : {},
          },
          {
            mapRoles: values => (values.every(value => Number.isFinite(Number(value))) ? values.map(Number) : null),
            projectPoint: values => [values[0] + values[1], values[1]],
          },
        ),
    });

  it('自定义斜交坐标的正法向不等于另一角色切向', () => {
    const options = { definitions: { coordinates: [custom(role => (role === 'x' ? [1, 0] : [1, 1]))] } };
    const normal = render(
      { properties: { orientation: { kind: 'coordinate', role: 'x', align: 'normal' } } },
      { type: 'skew' },
      options,
    )[0];
    const other = render(
      { properties: { orientation: { kind: 'coordinate', role: 'y', align: 'tangent' } } },
      { type: 'skew' },
      options,
    )[0];
    expect(normal.rotate).toBe(90);
    expect(other.rotate).toBe(45);
  });

  it('缺少坐标方向能力仅在显式请求时失败，且按角色精确校验 tangentAt', () => {
    const options = { definitions: { coordinates: [custom()] } };
    expect(render({}, { type: 'skew' }, options)).toHaveLength(1);
    expect(() =>
      render(
        { properties: { orientation: { kind: 'coordinate', role: 'x', align: 'tangent' } } },
        { type: 'skew' },
        options,
      ),
    ).toThrow(/tangentAt/);

    const xOnlyCoord = defineCoordinate({
      type: 'skew-x-only',
      schema: strictObject({ type: literal('skew-x-only') }),
      roles: ['x', 'y'],
      layout: () => ({ plotArea: { x: 0, y: 0, width: 300, height: 300 }, ranges: {} }),
      createFrame: () =>
        createCoordinateFrame(
          'skew-x-only',
          {
            x: { tangentAt: () => [0, 1] },
            y: {},
          },
          {
            mapRoles: values => (values.every(value => Number.isFinite(Number(value))) ? values.map(Number) : null),
            projectPoint: values => [values[0], values[1]],
          },
        ),
    });
    const xOnlyOpts = { definitions: { coordinates: [xOnlyCoord] } };
    expect(
      render(
        { properties: { orientation: { kind: 'coordinate', role: 'x', align: 'tangent' } } },
        { type: 'skew-x-only' },
        xOnlyOpts,
      )[0].rotate,
    ).toBeCloseTo(90);
    expect(() =>
      render(
        { properties: { orientation: { kind: 'coordinate', role: 'y', align: 'tangent' } } },
        { type: 'skew-x-only' },
        xOnlyOpts,
      ),
    ).toThrow(/tangentAt/);
  });

  it('外部方向回调失败保留原因并标明目标', () => {
    const cause = new Error('external direction failure');
    const options = {
      definitions: {
        coordinates: [
          custom(() => {
            throw cause;
          }),
        ],
      },
    };
    expect(() =>
      render(
        { properties: { orientation: { kind: 'coordinate', role: 'x', align: 'tangent' } } },
        { type: 'skew' },
        options,
      ),
    ).toThrow(expect.objectContaining({ cause, message: expect.stringContaining('target "0"') }));
  });

  it.each([null, [0, 0], [Infinity, 1]] as const)('无效方向 %s 不回退至屏幕方向', tangent => {
    const options = {
      definitions: { coordinates: [custom(() => (tangent === null ? null : [tangent[0], tangent[1]]))] },
    };
    expect(() =>
      render(
        { properties: { orientation: { kind: 'coordinate', role: 'x', align: 'normal' } } },
        { type: 'skew' },
        options,
      ),
    ).toThrow(/orientation.*target/);
  });

  it('坐标对齐共享旋转节点几何形状、连接端点和来源追溯', () => {
    const compile = (aligned: boolean) => {
      const spec = PlotSchema.parse({
        type: 'plot',
        namespace: 'plot',
        id: 'oriented',
        data: { reference: 'd' },
        coordinate: { type: 'polar2D', x: 'x', y: 'y', startAngle: 0, endAngle: 360 },
        scales: [
          { type: 'linear', name: 'x', domain: [0, 360], range: [0, 360] },
          { type: 'linear', name: 'y', domain: [0, 100], range: [0, 100] },
        ],
        marks: [
          {
            type: 'point',
            id: 'points',
            anchorId: { field: 'name', prefix: 'point' },
            encodings: { position: { x: { field: 'angle' }, y: { field: 'radius' } } },
            properties: {
              ...(aligned ? { orientation: { kind: 'coordinate', role: 'y', align: 'tangent' } } : {}),
              autoPadding: false,
              shape: 'rectangle',
              minimumSize: { width: 40, height: 10 },
              rotate: aligned ? 15 : 105,
            },
          },
          {
            type: 'link',
            encodings: {
              from: { mark: 'points', key: { field: 'name' } },
              to: { mark: 'points', key: { field: 'next' } },
            },
            properties: {},
          },
        ],
        guides: [],
      });
      return compileTestResult(
        { version: 1, type: 'scene', children: [spec] },
        {
          composites: createPlotCompositeDefinitions(
            {
              d: [
                { angle: 90, radius: 30, name: 'a', next: 'b' },
                { angle: 90, radius: 80, name: 'b', next: 'a' },
              ],
            },
            { layout: { width: 300, height: 300 }, provenance: true, datumProvenance: true },
          ),
        },
      ).scene;
    };
    expect(compile(true)).toEqual(compile(false));
  });

  it('T05: 文本点缺失主文本且无附属标签时跳过奇点行，不调用 tangentAt 也不调用节点 patch', () => {
    const tangentSpy = vi.fn((_role: string, mapped: ReadonlyArray<number>): [number, number] => {
      if (mapped[1] === 0) throw new Error('polar origin singularity');
      return [1, 0];
    });
    const writerSpy = vi.fn();
    const customChannel = defineChannel<number>({
      channel: 'customRotate',
      bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'number' ? (ctx.read(row) as number) : undefined) }),
    });
    const customRotatePatch = defineMarkLower({
      name: 'custom-rotate-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (node, ctx) => {
          const value = ctx.channel('customRotate');
          if (typeof value === 'number') {
            writerSpy(value);
            node.rotate = value;
          }
        },
      },
    });
    const spec = PlotSchema.parse({
      type: 'plot',
      namespace: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 'skew' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'point',
          lower: 'custom-rotate-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            text: 'txt',
            channels: { customRotate: 'rot' },
          },
          properties: {
            autoPadding: false,
            orientation: { kind: 'coordinate', role: 'x', align: 'tangent' },
          },
        },
      ],
    });
    const lowered = lowerPlotCandidate(
      spec,
      {
        d: [
          { x: 0, y: 0, txt: null, rot: 15 },
          { x: 5, y: 5, txt: 'ok', rot: 20 },
        ],
      },
      {
        layout: { width: 200, height: 200 },
        definitions: { coordinates: [custom(tangentSpy)], channels: [customChannel], markLowers: [customRotatePatch] },
        textMeasurer: measureLabel,
      },
    );
    const nodes = nodesOf(lowered.child);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].text).toBe('ok');
    expect(nodes[0].rotate).toBe(20);
    expect(tangentSpy).toHaveBeenCalledTimes(1);
    expect(writerSpy).toHaveBeenCalledTimes(1);
  });

  it('T07: placement + dx/dy + 外部 patch 改写 position 与 rotate 时，dx/dy 不叠加、tangentAt 读原始映射，且外部 patch 拥有最终 rotate 覆盖优先级（内置 rotate 仍叠加定向角）', () => {
    const shiftAdjustment: ScreenPositionAdjustmentDefinition = {
      kind: 'shift-x',
      space: 'screen',
      schema: strictObject({ kind: literal('shift-x') }),
      adjust: (_operation, { targets }) =>
        targets.map(target => (target.position === null ? null : [target.position[0] + 5, target.position[1]])),
    };
    const mutatePosAndRotate = defineChannel<number>({
      channel: 'mutateNode',
      bind: ctx => ({ evaluate: row => (typeof ctx.read(row) === 'number' ? (ctx.read(row) as number) : undefined) }),
    });
    const mutateNodePatch = defineMarkLower({
      name: 'mutate-node-patch',
      mode: 'patch',
      marks: ['point'],
      patch: {
        node: (node, ctx) => {
          const value = ctx.channel('mutateNode');
          if (typeof value === 'number') {
            if (Array.isArray(node.position)) {
              node.position = [node.position[0] + 100, node.position[1]];
            }
            node.rotate = value;
          }
        },
      },
    });
    const observedMapped: Array<ReadonlyArray<number>> = [];
    const tangentCoord = defineCoordinate({
      type: 't07-plane',
      schema: strictObject({ type: literal('t07-plane') }),
      roles: ['x', 'y'],
      layout: () => ({
        plotArea: { x: 0, y: 0, width: 200, height: 200 },
        ranges: { x: [0, 100] as [number, number], y: [0, 100] as [number, number] },
      }),
      createFrame: (_op, _layout, ctx) => {
        const tangentAt = (mapped: ReadonlyArray<number>): [number, number] => {
          observedMapped.push([...mapped]);
          return [0, 1]; // 90 deg
        };
        return createCoordinateFrame(
          't07-plane',
          {
            x: { scale: ctx.scales.x, tangentAt },
            y: { scale: ctx.scales.y, tangentAt },
          },
          {
            mapRoles: values => (values.every(value => Number.isFinite(Number(value))) ? values.map(Number) : null),
            projectPoint: ([x, y]) => [x, y],
          },
        );
      },
    });
    const spec = PlotSchema.parse({
      type: 'plot',
      namespace: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 't07-plane' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 100], range: [0, 100], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 100], range: [0, 100], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'point',
          lower: 'mutate-node-patch',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            channels: { mutateNode: 'rot' },
          },
          properties: {
            autoPadding: false,
            dx: 3,
            dy: 4,
            placement: { adjustments: [{ kind: 'shift-x' }] },
            orientation: { kind: 'coordinate', role: 'x', align: 'normal' }, // 90 + 90 = 180
          },
        },
      ],
    });
    const lowered = lowerPlotCandidate(
      spec,
      { d: [{ x: 10, y: 20, rot: 25 }] },
      {
        layout: { width: 200, height: 200 },
        definitions: {
          coordinates: [tangentCoord],
          channels: [mutatePosAndRotate],
          markLowers: [mutateNodePatch],
          positionAdjustments: [shiftAdjustment],
        },
        textMeasurer: measureLabel,
      },
    );
    const node = nodesOf(lowered.child)[0];
    // mapped (10, 20) -> placement (+5, 0) = (15, 20) -> dx/dy (+3, +4) = (18, 24) -> patch (+100, 0) = (118, 24)
    expect(node.position).toEqual([118, 24]);
    // tangentAt 读取原始映射参数 (10, 20) 而非 patch 改写后位置
    expect(observedMapped).toEqual([[10, 20]]);
    // ADR-040 breaking 语义：外部 patch 在内置定向旋转之后执行，对 node.rotate 拥有最终覆盖优先级
    expect(node.rotate).toBe(25);

    // 内置 encodings.rotate 仍与坐标定向旋转叠加（180 + 25 = 205）
    const builtinRotateSpec = PlotSchema.parse({
      type: 'plot',
      namespace: 'plot',
      data: { reference: 'd' },
      coordinate: { type: 't07-plane' },
      scales: [
        { type: 'linear', name: 'x', domain: [0, 100], range: [0, 100], domainPadding: 0 },
        { type: 'linear', name: 'y', domain: [0, 100], range: [0, 100], domainPadding: 0 },
      ],
      marks: [
        {
          type: 'point',
          encodings: {
            position: { x: { field: 'x' }, y: { field: 'y' } },
            rotate: 'rot',
          },
          properties: {
            autoPadding: false,
            orientation: { kind: 'coordinate', role: 'x', align: 'normal' }, // 90 + 90 = 180
          },
        },
      ],
    });
    const builtinLowered = lowerPlotCandidate(
      builtinRotateSpec,
      { d: [{ x: 10, y: 20, rot: 25 }] },
      {
        layout: { width: 200, height: 200 },
        definitions: { coordinates: [tangentCoord] },
        textMeasurer: measureLabel,
      },
    );
    expect(nodesOf(builtinLowered.child)[0].rotate).toBe(205);
  });
});
