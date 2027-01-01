import { commandArcPointAt, commandArcStart, commandArcSweep, commandEndpoint } from '@retikz/core';
import type { PathCommand } from '@retikz/core';
import { curve, intersect, point, vector2 } from '@retikz/math';
import type { Position } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import { RetikzStandardError } from '../../src';
import { createRibbon, ribbonDefinition } from '../../src/ribbon';
import type { InputRibbonConfig, IRRibbonCap } from '../../src/ribbon';
import { unitDirection } from '../../src/ribbon/shared';
import { compileTestResult } from '../helpers/compilation';
import { pathsOf } from '../helpers/scene-primitives';

const straight = {
  curve: 'line',
  start: [0, 0],
  end: [200, 0],
} satisfies InputRibbonConfig;

const outline = (input: InputRibbonConfig, precision = 8) => {
  const { scene } = compileTestResult(
    { type: 'scene', version: 1, children: [createRibbon(input)] },
    { composites: [ribbonDefinition], padding: 0, precision },
  );
  const paths = pathsOf(scene.primitives);
  expect(paths).toHaveLength(1);
  const { commands } = paths[0];
  expect(commands[0].kind).toBe('move');
  expect(commands.at(-1)?.kind).toBe('close');
  return commands;
};

const expectInvalid = (input: InputRibbonConfig, field: string) => {
  try {
    outline(input);
  } catch (error) {
    expect(error).toBeInstanceOf(RetikzStandardError);
    expect(error).toMatchObject({ details: { path: expect.arrayContaining([field]) } });
    return;
  }
  expect.fail('流带应拒绝无法确定的几何输入');
};

// 仅对最终 Scene 轮廓取样，截面测量不依赖流带内部的采样位置或段数
const sampleContour = (commands: Array<PathCommand>, scale = 1) => {
  const vertices: Array<Position> = [];
  const append = (p: Position) => {
    if (!vertices.length || point.distance(vertices[vertices.length - 1], p) > scale * 1e-7) vertices.push(p);
  };
  for (const command of commands) {
    const from = vertices[vertices.length - 1];
    switch (command.kind) {
      case 'move':
      case 'line':
        append(command.to);
        break;
      case 'close':
        append(vertices[0]);
        break;
      case 'arc':
      case 'ellipseArc': {
        expect(point.distance(from, commandArcStart(command))).toBeLessThan(scale * 1e-6);
        const { start, end } = commandArcSweep(command);
        for (let i = 1; i <= 64; i++) append(commandArcPointAt(command, start + ((end - start) * i) / 64));
        break;
      }
      case 'cubic':
      case 'quad': {
        const segment =
          command.kind === 'cubic'
            ? { ...command, kind: 'cubicBezier' as const, from }
            : { ...command, kind: 'quadraticBezier' as const, from };
        for (let i = 1; i <= 32; i++) append(curve.sampleAt(segment, i / 32).point);
        break;
      }
    }
  }
  return vertices;
};

const heightAt = (vertices: Array<Position>, x: number) => {
  const hits: Array<number> = [];
  for (let i = 1; i < vertices.length; i++) {
    const [x0, y0] = vertices[i - 1];
    const [x1, y1] = vertices[i];
    // 半开区间让恰好落在顶点的截线只计一次
    if (x >= Math.min(x0, x1) && x < Math.max(x0, x1)) hits.push(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0));
  }
  expect(hits).toHaveLength(2);
  return Math.abs(hits[1] - hits[0]);
};

const expectSimpleContour = (vertices: Array<Position>) => {
  for (let i = 1; i < vertices.length; i++) {
    const a1 = vertices[i - 1],
      a2 = vertices[i];
    for (let j = i + 2; j < vertices.length; j++) {
      if (i === 1 && j === vertices.length - 1) continue;
      const b1 = vertices[j - 1],
        b2 = vertices[j];
      if (Math.max(a1[0], a2[0]) < Math.min(b1[0], b2[0]) || Math.min(a1[0], a2[0]) > Math.max(b1[0], b2[0])) continue;
      if (intersect.segmentSegment({ a1, a2, b1, b2 })) expect.fail(`轮廓第 ${i} 与第 ${j} 条边相交`);
    }
  }
};

// 统一按接点向曲线内部取控制向量，兼容闭合路径的两种绕序
const expectHorizontalHandles = (
  commands: Array<PathCommand>,
  x: number,
  y: number,
  halfWidth: number,
  sign: number,
) => {
  const attachments: Array<number> = [];
  for (const [index, command] of commands.entries()) {
    if (command.kind !== 'cubic') continue;
    const from = commandEndpoint(commands[index - 1]);
    if (!from) throw new Error('曲线缺少起点');
    for (const [p, control] of [
      [from, command.control1],
      [command.to, command.control2],
    ]) {
      if (Math.abs(p[0] - x) > 1e-6 || Math.abs(Math.abs(p[1] - y) - halfWidth) > 1e-6) continue;
      const delta = vector2.sub(control, p);
      expect(sign * delta[0]).toBeGreaterThan(0);
      expect(delta[1] / delta[0]).toBeCloseTo(0, 5);
      attachments.push(p[1]);
    }
  }
  expect(attachments.sort((a, b) => a - b)).toEqual([expect.closeTo(y - halfWidth), expect.closeTo(y + halfWidth)]);
};

describe('RB-05 按弧长分配带宽与默认参数', () => {
  it('最简简写默认带宽为 24，且默认 S 曲线按主位移轴自动推导水平或竖直切线', () => {
    const horizontal = outline({ start: [0, 0], end: [180, 48] });
    expectHorizontalHandles(horizontal, 0, 0, 12, 1);
    expectHorizontalHandles(horizontal, 180, 48, 12, -1);
    expect(outline({ start: { position: [0, 0] }, end: { position: [180, 48] } })).toEqual(horizontal);
    expect(outline({ ...straight })).toEqual(outline({ ...straight, width: 24 }));
    // 竖向主位移自动按竖直方向进出（水平截口）
    const verticalBand = sampleContour(outline({ start: [0, 0], end: [48, 180], crossSection: 'section' }));
    expectSimpleContour(verticalBand);
    const startXs = verticalBand.filter(p => Math.abs(p[1]) < 1e-5).map(p => p[0]);
    expect(Math.max(...startXs) - Math.min(...startXs)).toBeCloseTo(24, 3);
  });

  it('空停靠点与空经由点列表均与省略时生成相同轮廓', () => {
    expect(outline({ ...straight, width: { value: 12, stops: [] }, via: [] })).toEqual(
      outline({ ...straight, width: 12 }),
    );
  });

  it('关键点束腰与双端停靠点在指定弧长处精确命中宽度', () => {
    const waist = sampleContour(
      outline({
        curve: 'line',
        start: { position: [0, 0], width: 32 },
        via: [{ position: [100, 0], width: 8 }],
        end: { position: [200, 0], width: 32 },
      }),
    );
    expect(heightAt(waist, 100)).toBeCloseTo(8, 5);
    expect(heightAt(waist, 50)).toBeCloseTo(20, 1);
    expect(heightAt(waist, 150)).toBeCloseTo(20, 1);
    const stops = sampleContour(outline({ ...straight, width: { value: 32, stops: [{ offset: 0.5, width: 6 }] } }));
    expect(heightAt(stops, 100)).toBeCloseTo(6, 5);
    const ramp = sampleContour(
      outline({
        ...straight,
        width: {
          interpolation: 'linear',
          stops: [
            { offset: 0, width: 8 },
            { offset: 1, width: 32 },
          ],
        },
      }),
    );
    expect(heightAt(ramp, 100)).toBeCloseTo(20, 5);
  });

  it('四分之一弧长处区分线性、三次平滑与阶跃，默认采用平滑插值', () => {
    const width = (interpolation?: 'linear' | 'smooth' | 'step') =>
      heightAt(
        sampleContour(
          outline({
            curve: 'line',
            width: interpolation ? { interpolation } : undefined,
            start: { position: [0, 0], width: 8 },
            end: { position: [200, 0], width: 40 },
          }),
        ),
        50,
      );
    expect(width('linear')).toBeCloseTo(16, 5);
    expect(width('smooth')).toBeCloseTo(13, 1);
    expect(width()).toBeCloseTo(13, 1);
    expect(width('step')).toBeCloseTo(8, 5);
  });
});

describe('RB-06 图一的直出段与 S 曲线衔接', () => {
  it('两条边从 290 到 420 保持精确直线，在接点与右侧竖截口处均为水平切线', () => {
    const commands = outline({
      start: [290, 140],
      via: [{ position: [420, 140], curve: 'line' }],
      end: { position: [640, 260], curve: 's-curve', direction: 'vertical' },
      width: { value: 24, interpolation: 'linear' },
    });
    for (const y of [128, 152]) {
      expect(
        commands.some((command, index) => {
          if (command.kind !== 'line') return false;
          const from = commandEndpoint(commands[index - 1]);
          return (
            from &&
            from[1] === y &&
            command.to[1] === y &&
            Math.min(from[0], command.to[0]) === 290 &&
            Math.max(from[0], command.to[0]) === 420
          );
        }),
      ).toBe(true);
    }
    expectHorizontalHandles(commands, 420, 140, 12, 1);
    expectHorizontalHandles(commands, 640, 260, 12, -1);
  });
});

describe('RB-07 截口与沿流向切线的协商', () => {
  it('最小非零分量组成的对角向量也归一化到单位长度', () => {
    expect(unitDirection([Number.MIN_VALUE, Number.MIN_VALUE])).toEqual([
      expect.closeTo(Math.SQRT1_2, 14),
      expect.closeTo(Math.SQRT1_2, 14),
    ]);
  });

  it('重复关键点和共线圆弧引导分别指向对应中间点或终点字段', () => {
    expect(() =>
      outline({
        ...straight,
        width: 12,
        start: [0, 0],
        via: [
          [50, 0],
          [50, 0],
        ],
        end: [100, 0],
      }),
    ).toThrowError(expect.objectContaining({ details: expect.objectContaining({ path: ['via', 1] }) }));
    expect(() =>
      outline({ width: 12, start: [0, 0], end: { position: [100, 0], curve: 'arc', tangent: 0 } }),
    ).toThrowError(expect.objectContaining({ details: expect.objectContaining({ path: ['end', 'curve'] }) }));
  });

  it('竖向截口引导默认 S 曲线水平出入', () => {
    const commands = outline({
      start: { position: [0, 0], direction: 'vertical' },
      end: { position: [160, 80], direction: 'vertical' },
      width: 20,
    });
    expectHorizontalHandles(commands, 0, 0, 10, 1);
    expectHorizontalHandles(commands, 160, 80, 10, -1);
  });

  it('斜直段仅改变截口，平行侧边不弯曲，平行于骨架的截口报错', () => {
    const commands = outline({
      start: { position: [0, 0], direction: 'vertical' },
      end: { position: [160, 80], direction: 'vertical' },
      curve: 'line',
      width: 20,
    });
    expect(commands.every(c => c.kind === 'move' || c.kind === 'line' || c.kind === 'close')).toBe(true);
    const vertices = sampleContour(commands).slice(0, -1);
    expect(vertices).toHaveLength(4);
    const offsets = (x: number) =>
      vertices
        .filter(p => p[0] === x)
        .map(p => p[1] - x / 2)
        .sort((a, b) => a - b);
    const start = offsets(0);
    expect(start).toHaveLength(2);
    expect(start[0]).toBeLessThan(0);
    expect(start[1]).toBeCloseTo(-start[0]);
    expect(offsets(160)).toEqual(start.map(value => expect.closeTo(value, 6)));
    expectInvalid({ ...straight, width: 20, end: { position: [200, 0], direction: 'horizontal' } }, 'direction');
  });

  it('显式反向切线令同侧端点向右回弯', () => {
    const commands = outline({
      start: { position: [0, 0], tangent: 0, direction: 'vertical' },
      end: { position: [0, 120], tangent: 180, direction: 'vertical' },
      width: 16,
    });
    expectHorizontalHandles(commands, 0, 0, 8, 1);
    expectHorizontalHandles(commands, 0, 120, 8, 1);
    expect(Math.max(...sampleContour(commands).map(p => p[0]))).toBeGreaterThan(8);
  });

  it('穿点平滑曲线同时遵守起点端面和终点切线', () => {
    const commands = outline({
      curve: 'smooth',
      start: { position: [0, 0], direction: 'vertical' },
      via: [[100, 70]],
      end: { position: [200, 0], tangent: [1, 0] },
      width: 12,
    });
    expectHorizontalHandles(commands, 0, 0, 6, 1);
    expectHorizontalHandles(commands, 200, 0, 6, -1);
    const middle = sampleContour(commands).filter(p => Math.abs(p[0] - 100) < 1e-5);
    expect(middle.map(p => p[1])).toEqual(expect.arrayContaining([expect.closeTo(64), expect.closeTo(76)]));
  });
});

describe('RB-08 图二的平行截面与法向截面', () => {
  it('旋转截口在三次段的拟合采样点之间短暂翻转也报错', () => {
    expectInvalid(
      {
        start: { position: [0, 0], tangent: 30, direction: -60 },
        end: { position: [10, 0], tangent: 0, direction: -140 },
        tension: 1.1,
        width: 2,
        crossSection: 'section',
      },
      'crossSection',
    );
  });

  it('圆心弧的斜切接点与带身中部保留相同的法向厚度', () => {
    const commands = outline({
      curve: 'line',
      start: { position: [0, 0], direction: 'vertical' },
      end: { position: [100, 100], direction: 'vertical', cap: { kind: 'arc', center: [80, 100] } },
      width: 20,
    });
    const arc = commands.find(c => c.kind === 'arc');
    if (!arc) throw new Error('缺少圆心型端弧');
    const chord = vector2.sub(commandArcPointAt(arc, arc.endAngle), commandArcStart(arc));
    expect(vector2.dot(chord, [-Math.SQRT1_2, Math.SQRT1_2])).toBeCloseTo(20, 5);
    expect(heightAt(sampleContour(commands), 50) * Math.SQRT1_2).toBeCloseTo(20, 5);
    // 圆心在斜线中轴上时圆切线垂直于骨架，不应叠加截口投影缩放（端弧弧长严格为 20，中部法向厚约 19.79 而非 28.28）
    const radial = outline({
      curve: 'line',
      start: { position: [0, 0], direction: 'vertical' },
      end: { position: [100, 100], direction: 'vertical', cap: { kind: 'arc', center: [80, 80] } },
      width: 20,
    });
    const radialArc = radial.find(c => c.kind === 'arc');
    if (!radialArc) throw new Error('缺少中轴圆心端弧');
    const radialSweep = commandArcSweep(radialArc);
    expect((radialArc.radius * Math.abs(radialSweep.end - radialSweep.start) * Math.PI) / 180).toBeCloseTo(20, 5);
    expect(heightAt(sampleContour(radial), 50) * Math.SQRT1_2).toBeCloseTo(19.79, 2);
  });

  it('无向截口的短角插值经过切线或三次曲线在平行轴间折返时拒绝反转', () => {
    expectInvalid(
      {
        ...straight,
        width: 12,
        crossSection: 'section',
        start: { position: [0, 0], direction: -10 },
        end: { position: [200, 0], direction: -170 },
      },
      'crossSection',
    );
    expectInvalid(
      {
        ...straight,
        curve: 's-curve',
        tension: 1.5,
        width: 12,
        crossSection: 'section',
        start: { position: [0, 0], direction: 'vertical' },
        end: { position: [200, 0], direction: 'vertical' },
      },
      'crossSection',
    );
    expectInvalid(
      {
        curve: 's-curve',
        tension: 1.099,
        width: 2,
        crossSection: 'section',
        start: { position: [0, 0], tangent: 30, direction: -60 },
        end: { position: [10, 0], tangent: 0, direction: -140 },
      },
      'crossSection',
    );
  });

  it('斜切圆头保留法向厚度，平行截面则保留截口长度', () => {
    const input = {
      curve: 'line',
      start: { position: [0, 0], direction: 'vertical', cap: 'round' },
      end: { position: [160, 200], direction: 'vertical', cap: 'round' },
      width: 44,
    } satisfies InputRibbonConfig;
    const normal = sampleContour(outline(input));
    expect((heightAt(normal, 80) * 160) / Math.hypot(160, 200)).toBeCloseTo(44, 5);
    expect(heightAt(sampleContour(outline({ ...input, crossSection: 'section' })), 80)).toBeCloseTo(44, 5);
  });

  it('等宽多段三次骨架沿平行截口逐段平移，端点停靠和轴反向不改变控制柄', () => {
    const input = {
      start: { position: [0, 0], direction: 'vertical' },
      via: [[100, 50]],
      end: { position: [200, 100], direction: 'vertical' },
      width: 20,
      crossSection: 'section',
    } satisfies InputRibbonConfig;
    const commands = outline({
      ...input,
      end: { position: [200, 100], direction: [0, -1] },
      width: {
        value: 20,
        stops: [
          { offset: 0, width: 20 },
          { offset: 1, width: 20 },
        ],
      },
    });
    expect(commands).toEqual(outline(input));
    expect(outline({ ...input, width: { value: 20, stops: [{ offset: 0.25, width: 20 }] } })).toEqual(commands);
    const cubics = commands.filter(c => c.kind === 'cubic');
    expect(cubics).toHaveLength(4);
    expect(cubics[0].control1).toEqual([expect.closeTo(Math.hypot(100, 50) / 2, 6), -10]);
    expect(cubics[3].control2).toEqual([expect.closeTo(Math.hypot(100, 50) / 2, 6), 10]);
  });

  it('陡斜桑基带的竖截面始终高 44 且无自交，法向模式沿中部法线等厚', () => {
    const input = {
      start: { position: [0, 0], direction: 'vertical' },
      end: { position: [160, 200], direction: 'vertical' },
      width: 44,
    } satisfies InputRibbonConfig;
    const section = sampleContour(outline({ ...input, crossSection: 'section' }));
    for (const x of [1, 10, 32, 64, 80, 103, 128, 150, 159]) expect(heightAt(section, x)).toBeCloseTo(44, 3);
    expectSimpleContour(section);
    const normal = sampleContour(outline({ ...input, crossSection: 'normal' }));
    expect(heightAt(normal, 80)).toBeGreaterThan(44);
    // 对称 S 曲线中点到两侧最近点的距离等于半带宽
    for (const sign of [-1, 1]) {
      const distances = normal.filter(([x, y]) => sign * (y - 1.25 * x) > 0).map(p => point.distance(p, [80, 100]));
      expect(Math.min(...distances)).toBeCloseTo(22, 1);
    }
    // 精确 90° 与 0° 数值截口在 section 模式下不因 cos(90°) 极小负值而翻转崩溃
    const rightAngle = sampleContour(
      outline({
        start: { position: [0, 0], direction: 90 },
        end: { position: [120, 120], direction: 0 },
        width: 20,
        crossSection: 'section',
      }),
    );
    expectSimpleContour(rightAngle);

    // 陡斜桑基带增加中间途经点时，不因单段子弦 |dy| > |dx| 折转成竖直切线导致平行截面崩溃
    const withMidpoint = sampleContour(
      outline({
        start: { position: [0, 0], direction: 'vertical' },
        via: [[80, 100]],
        end: { position: [160, 200], direction: 'vertical' },
        width: 44,
        crossSection: 'section',
      }),
    );
    expect(heightAt(withMidpoint, 80)).toBeCloseTo(44, 3);
    expectSimpleContour(withMidpoint);

    // direction: 'auto' 下圆心型弧断面与骨架平行时错误指向 cap.center 而非 direction
    expect(() =>
      outline({
        curve: 'line',
        start: [0, 0],
        end: { position: [100, 0], cap: { kind: 'arc', center: [100, 50] } },
        width: 20,
      }),
    ).toThrowError(expect.objectContaining({ details: expect.objectContaining({ path: ['end', 'cap', 'center'] }) }));
  });
});

describe('RB-09 双圆弧和弦的解析轮廓', () => {
  it.each([
    [0, 100],
    [80, 60],
  ])('不同端宽与相邻扇区共用圆心，终点为 (%i, %i)', (x, y) => {
    const cap = { kind: 'arc', center: [0, 0], side: 'inner' } satisfies IRRibbonCap;
    const input = {
      start: { position: [100, 0], width: 36, cap },
      end: { position: [x, y], width: 24, cap },
      curve: 'chord',
    } satisfies InputRibbonConfig;
    const commands = outline(input);
    expect(commands).toEqual(outline({ ...input, focus: [0, 0], tension: 2 / 3 }));
    const drawing = commands.filter(command => command.kind !== 'move' && command.kind !== 'close');
    expect(drawing).toHaveLength(4);
    const arcs = drawing.filter(command => command.kind === 'arc');
    expect(arcs).toHaveLength(2);
    expect(drawing.filter(command => command.kind === 'cubic')).toHaveLength(2);
    // 两个端面必须保留不同宽度，弦长和弧长的差异在本例中小于一个用户单位
    const spans = arcs.map(arc => point.distance(commandArcStart(arc), commandArcPointAt(arc, arc.endAngle)));
    expect(Math.min(...spans)).toBeCloseTo(24, 0);
    expect(Math.max(...spans)).toBeCloseTo(36, 0);
    for (const [index, command] of commands.entries()) {
      if (command.kind === 'arc') expect(command.center).toEqual([0, 0]);
      if (command.kind !== 'cubic') continue;
      const from = commandEndpoint(commands[index - 1]);
      if (!from) throw new Error('和弦侧边缺少起点');
      // 二次贝塞尔以焦点为控制点，升阶后三次控制点距焦点恰为接点距离的 1/3
      expect(point.distance(command.control1, vector2.scale(from, 1 / 3))).toBeLessThan(1e-6);
      expect(point.distance(command.control2, vector2.scale(command.to, 1 / 3))).toBeLessThan(1e-6);
    }
    expectSimpleContour(sampleContour(commands));
  });

  const rim = { kind: 'arc', center: [0, 0] } satisfies IRRibbonCap;
  const chord = {
    curve: 'chord',
    start: { position: [100, 0], width: 10, cap: rim },
    end: { position: [20, 6], width: 5, cap: rim },
  } satisfies InputRibbonConfig;

  it('不等半径和弦的侧边互不交叉且不穿过较小端弧', () => {
    const commands = outline(chord);
    expect(commands.map(c => c.kind)).toEqual(['move', 'cubic', 'arc', 'cubic', 'arc', 'close']);
    expectSimpleContour(sampleContour(commands));
    const scale = 1e-8;
    const scaled = outline(
      {
        ...chord,
        start: { position: [100 * scale, 0], width: 10 * scale, cap: rim },
        end: { position: [20 * scale, 6 * scale], width: 5 * scale, cap: rim },
      },
      16,
    );
    const normalized = sampleContour(scaled, scale).map(p => vector2.scale(p, 1 / scale));
    expectSimpleContour(normalized);
    expect(normalized).toEqual(sampleContour(commands).map(([x, y]) => [expect.closeTo(x, 5), expect.closeTo(y, 5)]));
  });

  it('显式全局或入段张力无法形成简单和弦时拒绝静默缩短控制柄', () => {
    expect(() => outline({ ...chord, tension: 2 / 3 })).toThrowError(
      expect.objectContaining({ details: expect.objectContaining({ path: ['tension'] }) }),
    );
    expect(() => outline({ ...chord, end: { ...chord.end, tension: 2 / 3 } })).toThrowError(
      expect.objectContaining({ details: expect.objectContaining({ path: ['end', 'tension'] }) }),
    );
  });

  it('同圆断面按 Core 实际扫角判交，390 度弧与另一个 20 度弧分离', () => {
    const commands = outline({
      ...chord,
      start: { position: [100, 0], width: (100 * 390 * Math.PI) / 180, cap: rim },
      end: { position: [0, 100], width: (100 * 20 * Math.PI) / 180, cap: rim },
    });
    const sweeps = commands.filter(c => c.kind === 'arc').map(commandArcSweep);
    expect(sweeps.map(({ start, end }) => Math.abs(end - start))).toEqual([expect.closeTo(20), expect.closeTo(30)]);
    expectSimpleContour(sampleContour(commands));
  });

  it('端点停靠与关键点宽度等价，偏离圆心的焦点仍控制两条解析侧边', () => {
    const input = {
      curve: 'chord',
      start: { position: [100, 0], width: 10, cap: rim },
      end: { position: [0, 100], width: 5, cap: rim },
      focus: [5, 5],
    } satisfies InputRibbonConfig;
    const commands = outline({
      ...input,
      start: { position: [100, 0], cap: rim },
      end: { position: [0, 100], cap: rim },
      width: {
        stops: [
          { offset: 0, width: 10 },
          { offset: 1, width: 5 },
        ],
      },
    });
    expect(commands).toEqual(outline(input));
    const curves = commands.filter(c => c.kind === 'cubic');
    expect(curves).toHaveLength(2);
    for (const c of curves) {
      expect(point.distance(c.control2, point.along(c.to, vector2.sub(input.focus, c.to), 2 / 3))).toBeLessThan(1e-6);
    }
    expectSimpleContour(sampleContour(commands));
  });

  it('同圆上的重叠端弧不允许拼成和弦，产生回环的张力也应被拒绝', () => {
    expectInvalid(
      {
        curve: 'chord',
        start: { position: [100, 0], cap: rim },
        end: { position: [96, 28], cap: rim },
        width: 40,
      },
      'cap',
    );
    expectInvalid({ ...chord, tension: 2.1 }, 'tension');
  });

  it('焦点与显式端弧侧别冲突时定位到该端 side', () => {
    expect(() =>
      outline({ ...chord, start: { ...chord.start, cap: { kind: 'arc', center: [0, 0], side: 'outer' } } }),
    ).toThrowError(expect.objectContaining({ details: expect.objectContaining({ path: ['start', 'cap', 'side'] }) }));
    expect(() => outline({ ...chord, focus: [40, 12] })).toThrowError(
      expect.objectContaining({ details: expect.objectContaining({ path: ['end', 'cap', 'side'] }) }),
    );
  });

  it('无显式焦点且两端圆心不同时拒绝和弦', () => {
    expectInvalid(
      {
        ...straight,
        curve: 'chord',
        width: 12,
        start: { position: [0, 0], cap: { kind: 'arc', center: [50, 0] } },
        end: { position: [200, 0], cap: { kind: 'arc', center: [150, 0] } },
      },
      'focus',
    );
  });
});
