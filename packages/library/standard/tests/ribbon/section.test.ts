import { calculatePathBounds, commandArcPointAt, commandArcSweep, commandEndpoint } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { RetikzStandardError } from '../../src';
import { createRibbon, ribbonDefinition } from '../../src/ribbon';
import type { InputRibbonConfig, IRRibbonCap } from '../../src/ribbon';
import { compileTestResult } from '../helpers/compilation';
import { pathsOf } from '../helpers/scene-primitives';

const base = {
  start: [0, 0],
  end: [100, 0],
  width: 20,
  curve: 'line',
} satisfies InputRibbonConfig;

const compile = (input: InputRibbonConfig) =>
  compileTestResult(
    { type: 'scene', version: 1, children: [createRibbon(input)] },
    { composites: [ribbonDefinition], padding: 0, precision: 8 },
  ).scene;

const section = (cap: IRRibbonCap, width = 20) => {
  const scene = compile({ ...base, width, end: { position: [100, 0], cap } });
  const paths = pathsOf(scene.primitives);
  expect(paths).toHaveLength(1);
  const { commands } = paths[0];
  expect(commands[0].kind).toBe('move');
  expect(commands.at(-1)?.kind).toBe('close');
  const bounds = calculatePathBounds(commands);
  if (!bounds) throw new Error('流带没有几何包围盒');
  expect(Object.values(bounds).every(Number.isFinite)).toBe(true);
  const vertices = commands.map(commandEndpoint).filter(p => p !== null);
  return { commands, vertices, bounds, right: bounds.x + bounds.width, layout: scene.layout };
};

describe('RB-04 断面简写与完整对象等价', () => {
  it.each(['flat', 'square', 'round', 'arrow', 'chevron'] as const)('两端 %s 简写生成相同的 Scene', kind => {
    const both = (cap: IRRibbonCap) =>
      compile({ ...base, start: { position: [0, 0], cap }, end: { position: [100, 0], cap } });
    expect(both(kind)).toEqual(both({ kind }));
  });
});

describe('RB-10 断面几何、轮廓极值与退化', () => {
  it('平截口不外延，矩形按半带宽或指定长度外延，圆头包含半圆顶点', () => {
    expect(section('flat').bounds).toEqual({ x: 0, y: -10, width: 100, height: 20 });
    expect(section('square').right).toBeCloseTo(110);
    expect(section({ kind: 'square', length: 7 }).vertices).toEqual(
      expect.arrayContaining([
        [107, -10],
        [107, 10],
      ]),
    );
    const round = section('round');
    expect(round.right).toBeCloseTo(110);
    expect(round.layout.x + round.layout.width).toBeCloseTo(110);
    expect(round.commands).toContainEqual(expect.objectContaining({ kind: 'arc', center: [100, 0], radius: 10 }));
  });

  it('圆心型断面沿指定圆心闭合，拱高与半径型断面分别控制凸凹和长短弧', () => {
    const centered = section({ kind: 'arc', center: [20, 0], side: 'inner' });
    expect(centered.commands).toContainEqual(expect.objectContaining({ kind: 'arc', center: [20, 0] }));
    const convex = section({ kind: 'arc', bulge: 4 });
    expect(convex.right).toBeCloseTo(104);
    expect(convex.layout.x + convex.layout.width).toBeCloseTo(104);
    const concave = section({ kind: 'arc', bulge: -4 });
    expect(concave.right).toBeCloseTo(100);
    const notch = concave.commands.find(command => command.kind === 'arc');
    if (!notch) throw new Error('负拱高断面缺少内凹圆弧');
    const { start, end } = commandArcSweep(notch);
    expect(commandArcPointAt(notch, (start + end) / 2)).toEqual([expect.closeTo(96), expect.closeTo(0)]);
    const radius = 12.5;
    // 半弦长 10、圆心至弦距离 7.5，劣弧与优弧拱高分别为 5、20
    expect(section({ kind: 'arc', radius }).right).toBeCloseTo(105);
    expect(section({ kind: 'arc', radius, sweep: 'long' }).right).toBeCloseTo(120);
    expect(section({ kind: 'arc', radius, bend: 'inward' }).right).toBeCloseTo(100);
  });

  it.each([1e-18, -1e-18])('极浅拱高 %s 使用原接点直线收口', bulge => {
    expect(section({ kind: 'arc', bulge }).commands).toEqual(section('flat').commands);
  });

  it('沿圆弧回退的箭底位于裁切截面，箭尖仍在终点', () => {
    const scene = compile({
      ...base,
      start: [0, 0],
      end: { position: [100, 100], curve: 'arc', tangent: 90, cap: { kind: 'arrow', length: 20 } },
    });
    const vertices = pathsOf(scene.primitives)[0].commands.map(commandEndpoint);
    expect(vertices).toContainEqual([100, 100]);
    for (const radius of [90, 110])
      expect(vertices).toContainEqual([
        expect.closeTo(radius * Math.cos(0.2), 5),
        expect.closeTo(100 - radius * Math.sin(0.2), 5),
      ]);
  });

  it('箭尖对齐时内缩箭身，外延时从端点起算，箭翼可宽于带身', () => {
    const arrow = { kind: 'arrow', length: 18, wing: 36 } as const;
    const aligned = section({ ...arrow, tip: 'align' });
    expect(aligned.right).toBeCloseTo(100);
    expect(aligned.vertices).toContainEqual([100, 0]);
    expect(aligned.vertices.some(([x, y]) => x === 82 && Math.abs(y) > 10)).toBe(true);
    expect(aligned.bounds.height).toBeGreaterThan(20);
    const extended = section({ ...arrow, tip: 'extend' });
    expect(extended.right).toBeCloseTo(118);
    expect(extended.vertices).toContainEqual([118, 0]);
  });

  it('对齐箭底恰落在阶跃处时按保留区间取宽度', () => {
    const input = {
      ...base,
      width: {
        value: 20,
        interpolation: 'step',
        stops: [{ offset: 0.5, width: 40 }],
      },
    } satisfies InputRibbonConfig;
    const arrow = { kind: 'arrow', tip: 'align', length: 50 } satisfies IRRibbonCap;
    const cases: Array<[Partial<InputRibbonConfig>, number]> = [
      [{ end: { position: [100, 0], cap: arrow } }, 10],
      [{ start: { position: [0, 0], cap: arrow } }, 20],
    ];
    for (const [patch, half] of cases) {
      const scene = compile({ ...input, ...patch });
      const vertices = pathsOf(scene.primitives)[0].commands.map(commandEndpoint);
      expect(vertices).toEqual(
        expect.arrayContaining([
          [50, -half],
          [50, half],
        ]),
      );
    }
    // 浮点舍入导致 0.58 * 100 与 100 - 42 存在极小偏差时仍取保留侧宽度 20
    const rounded = compile({
      ...base,
      width: {
        value: 20,
        interpolation: 'step',
        stops: [{ offset: 0.58, width: 40 }],
      },
      end: { position: [100, 0], cap: { kind: 'arrow', tip: 'align', length: 42 } },
    });
    expect(pathsOf(rounded.primitives)[0].commands.map(commandEndpoint)).toEqual(
      expect.arrayContaining([
        [58, -10],
        [58, 10],
      ]),
    );
  });

  it('两端斜切折角各自在深度预算内但彼此相交时报错', () => {
    const cut = { direction: -25, cap: { kind: 'chevron', depth: 40 } } as const;
    expect(() =>
      compile({ ...base, width: 200, start: { position: [0, 0], ...cut }, end: { position: [100, 0], ...cut } }),
    ).toThrowError(RetikzStandardError);
  });

  it('折角向带内凹入，默认深度取带宽的 35%', () => {
    expect(section('chevron').vertices).toContainEqual([93, 0]);
    expect(section({ kind: 'chevron', depth: 12 }).vertices).toContainEqual([88, 0]);
  });

  it.each(['flat', 'square', 'round', 'chevron'] as const)('零宽 %s 收敛到端点，整带退化仍保留有限路径', cap => {
    const zero = section(cap, 0);
    expect(zero.bounds).toEqual({ x: 0, y: 0, width: 100, height: 0 });
    const tapered = compile({ ...base, end: { position: [100, 0], width: 0, cap } });
    const path = pathsOf(tapered.primitives)[0];
    expect(path.commands.map(commandEndpoint)).toContainEqual([100, 0]);
    expect(calculatePathBounds(path.commands)).toEqual({ x: 0, y: -10, width: 100, height: 20 });
  });

  const penetration: Array<{ input: InputRibbonConfig; path: Array<string>; maximum: number }> = [
    {
      input: {
        ...base,
        via: [[100, 0]],
        end: { position: [100, 50], cap: { kind: 'arrow', length: 80 } },
      },
      path: ['end', 'cap', 'length'],
      maximum: 50,
    },
    {
      input: {
        ...base,
        via: [[100, 0]],
        end: { position: [100, 20], cap: { kind: 'chevron', depth: 40 } },
      },
      path: ['end', 'cap', 'depth'],
      maximum: 20,
    },
    {
      input: {
        ...base,
        via: [[100, 0]],
        end: { position: [100, 30], cap: { kind: 'arc', bulge: -15 } },
      },
      path: ['end', 'cap', 'bulge'],
      maximum: 30,
    },
    {
      input: { ...base, end: { position: [100, 0], cap: { kind: 'arc', bulge: -120 } } },
      path: ['end', 'cap', 'bulge'],
      maximum: 100,
    },
    {
      input: {
        ...base,
        start: { position: [0, 0], cap: { kind: 'arc', radius: 12.5, bend: 'inward' } },
        end: [4, 0],
      },
      path: ['start', 'cap', 'radius'],
      maximum: 4,
    },
    {
      input: {
        ...base,
        start: { position: [0, 0], cap: { kind: 'arrow', length: 98 } },
        end: { position: [100, 0], cap: { kind: 'arc', bulge: -4 } },
      },
      path: ['end', 'cap', 'bulge'],
      maximum: 2,
    },
    {
      input: {
        ...base,
        end: { position: [5, 0], cap: 'arrow' },
      },
      path: ['end', 'cap'],
      maximum: 5,
    },
    {
      input: {
        ...base,
        start: { position: [0, 0], cap: 'chevron' },
        end: [5, 0],
      },
      path: ['start', 'cap'],
      maximum: 5,
    },
  ];

  it.each(penetration)('内缩或内凹超出可用长度时报告 $path 与上限 $maximum', ({ input, path, maximum }) => {
    expect(() => compile(input)).toThrowError(
      expect.objectContaining({
        message: expect.stringContaining(String(maximum)),
        details: expect.objectContaining({ path, fieldPath: path }),
      }),
    );
  });

  it('单侧对齐时箭头尖端与箭翼均对齐带体中心', () => {
    for (const [align, centerY] of [
      ['left', -10],
      ['right', 10],
    ] as const) {
      for (const [tip, tipX] of [
        ['align', 100],
        ['extend', 116],
      ] as const) {
        const endCap = compile({
          ...base,
          align,
          end: { position: [100, 0], cap: { kind: 'arrow', tip, length: 16, wing: 30 } },
        });
        const points = pathsOf(endCap.primitives)[0].commands.map(commandEndpoint);
        expect(points).toContainEqual([tipX, centerY]);
      }
    }
  });

  it('箭翼在弧长预算内穿过转角前的带边时也拒绝', () => {
    expect(() =>
      compile({
        ...base,
        via: [[100, 0]],
        end: { position: [100, 50], cap: { kind: 'arrow', length: 42 } },
      }),
    ).toThrowError(expect.objectContaining({ details: expect.objectContaining({ path: ['end', 'cap', 'length'] }) }));
  });

  const invalid: Array<{ reason: string; input: InputRibbonConfig; path: Array<string> }> = [
    {
      reason: '零宽无法决定圆弧扫向',
      input: { ...base, width: 0, end: { position: [100, 0], cap: { kind: 'arc', radius: 10 } } },
      path: ['end', 'cap'],
    },
    {
      reason: '圆弧半径小于半弦长',
      input: { ...base, end: { position: [100, 0], cap: { kind: 'arc', radius: 9 } } },
      path: ['end', 'cap', 'radius'],
    },
    {
      reason: '对齐箭头内缩过深',
      input: { ...base, start: { position: [0, 0], cap: { kind: 'arrow', tip: 'align', length: 101 } } },
      path: ['start', 'cap', 'length'],
    },
    {
      reason: '折角穿透另一端',
      input: { ...base, end: { position: [100, 0], cap: { kind: 'chevron', depth: 101 } } },
      path: ['end', 'cap', 'depth'],
    },
    {
      reason: '骨架所有点重合',
      input: {
        ...base,
        start: [7, 3],
        via: [[7, 3]],
        end: [7, 3],
      },
      path: ['end'],
    },
  ];
  it.each(invalid)('$reason 时报告对应字段路径', ({ input, path }) => {
    try {
      compile(input);
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzStandardError);
      expect(error).toMatchObject({ details: { path: expect.arrayContaining(path) } });
      return;
    }
    expect.fail('退化输入应触发结构化错误');
  });
});
