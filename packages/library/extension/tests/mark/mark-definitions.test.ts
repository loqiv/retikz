import type {
  GroupPrimitive,
  IRPathMark,
  IRScene,
  MarkDefinition,
  MarkEmitContext,
  ScenePrimitive,
} from '@retikz/core';
import { resolveCoreProviderDependencies } from '@retikz/core';
import {
  extensionArrowDefinitions,
  BuiltinExtensionMarkName,
  asteriskMarkDefinition,
  breakMarkDefinition,
  bullseyeMarkDefinition,
  chevronsMarkDefinition,
  dashMarkDefinition,
  extensionMarkDefinitions,
  extensionMarkProviders,
  halfCircleMarkDefinition,
  openStarMarkDefinition,
  oplusMarkDefinition,
  otimesMarkDefinition,
  ticksMarkDefinition,
  triangleMarkDefinition,
} from '@retikz/extension';
import type { JsonObject } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { compileTestResult } from '../helpers/compilation';

const firstGroup = (primitives: ReadonlyArray<ScenePrimitive>): GroupPrimitive | undefined =>
  primitives.find((primitive): primitive is GroupPrimitive => primitive.type === 'group');

const markScene = (marks: ReadonlyArray<IRPathMark>): IRScene => ({
  type: 'scene',
  version: 1,
  children: [
    {
      type: 'path',
      children: [
        { type: 'step', kind: 'move', to: [0, 0] },
        { type: 'step', kind: 'line', to: [100, 0] },
      ],
      marks: [...marks],
    },
  ],
});

const createContext = (params: Record<string, unknown> = {}): MarkEmitContext => ({
  params: params as MarkEmitContext['params'],
  stroke: '#1e293b',
  fill: '#38bdf8',
  strokeWidth: 1.5,
  round: value => Math.round(value * 100) / 100,
});

const emitMark = (
  definition: MarkDefinition,
  params: Record<string, unknown> = {},
  contextOverrides: Partial<MarkEmitContext> = {},
): Array<ScenePrimitive> => {
  const parsedParams = definition.paramsSchema ? definition.paramsSchema.parse(params) : params;
  return [...definition.emit({ ...createContext(parsedParams), ...contextOverrides })];
};

describe('扩展可选路径标记定义', () => {
  it('全部 14 个标记与 Core 和 Extension 箭头零重名，可同时注册且正常编译', () => {
    const compiled = compileTestResult(
      markScene(
        extensionMarkDefinitions.map((definition, index) => ({
          position: (index + 1) / (extensionMarkDefinitions.length + 1),
          shape: definition.name,
        })),
      ),
      {
        arrows: extensionArrowDefinitions,
        marks: extensionMarkDefinitions,
      },
    );

    const pathGroup = firstGroup(compiled.scene.primitives);
    const markGroups = (pathGroup?.children ?? []).filter(
      (child): child is GroupPrimitive => child.type === 'group' && child.children.length > 0,
    );
    expect(markGroups).toHaveLength(14);
    expect(extensionMarkDefinitions.map(item => item.name)).toEqual(Object.values(BuiltinExtensionMarkName));
  });

  it('未显式注入 mark 定义时编译失败，通过 provider graph 装配可解析', () => {
    expect(() => compileTestResult(markScene([{ position: 0.5, shape: 'oplus' }]))).toThrow(
      /Unknown provider 'oplus'/i,
    );

    const resolved = resolveCoreProviderDependencies({
      contributions: [
        {
          roots: [{ capability: 'mark', name: BuiltinExtensionMarkName.Oplus }],
          providers: extensionMarkProviders,
        },
      ],
    });
    expect(resolved.marks).toEqual([oplusMarkDefinition]);
  });

  it('oplus 与 otimes 支持默认空心和 params.filled 填充模式', () => {
    const hollowOplus = emitMark(oplusMarkDefinition);
    expect(hollowOplus).toHaveLength(2);
    expect(hollowOplus[0]).toMatchObject({ type: 'ellipse', cx: 5, cy: 5, fill: 'none', stroke: '#1e293b' });

    const filledOplus = emitMark(oplusMarkDefinition, { filled: true });
    expect(filledOplus[0]).toMatchObject({ type: 'ellipse', fill: '#38bdf8', stroke: '#1e293b' });

    const filledOtimesFallback = emitMark(otimesMarkDefinition, { filled: true }, { fill: 'none' });
    expect(filledOtimesFallback[0]).toMatchObject({ type: 'ellipse', fill: '#1e293b', stroke: '#1e293b' });
  });

  it('asterisk 支持 6 射线与 8 射线配置', () => {
    const six = emitMark(asteriskMarkDefinition);
    expect(six).toHaveLength(1);
    expect(six[0]?.type === 'path' ? six[0].commands.filter(c => c.kind === 'move').length : 0).toBe(3);

    const eight = emitMark(asteriskMarkDefinition, { rays: 8 });
    expect(eight[0]?.type === 'path' ? eight[0].commands.filter(c => c.kind === 'move').length : 0).toBe(4);
  });

  it('ticks 支持 count、angle 与 spacing 参数', () => {
    const single = emitMark(ticksMarkDefinition);
    expect(single[0]?.type === 'path' ? single[0].commands : []).toEqual([
      { kind: 'move', to: [5, 1] },
      { kind: 'line', to: [5, 9] },
    ]);

    const triple = emitMark(ticksMarkDefinition, { count: 3, spacing: 2 });
    const moves = triple[0]?.type === 'path' ? triple[0].commands.filter(c => c.kind === 'move') : [];
    expect(moves.map(c => c.to[0])).toEqual([3, 5, 7]);

    const slanted = emitMark(ticksMarkDefinition, { angle: 30 });
    expect(slanted).toMatchObject([
      {
        type: 'path',
        commands: [
          { kind: 'move', to: [3, 1.54] },
          { kind: 'line', to: [7, 8.46] },
        ],
      },
    ]);
  });

  it('chevrons 支持 1 到 3 个折角和 spacing', () => {
    const one = emitMark(chevronsMarkDefinition, { count: 1 });
    expect(one).toMatchObject([
      {
        type: 'path',
        commands: [
          { kind: 'move', to: [3.5, 1.5] },
          { kind: 'line', to: [6.5, 5] },
          { kind: 'line', to: [3.5, 8.5] },
        ],
      },
    ]);
    const defaultTwo = emitMark(chevronsMarkDefinition);
    expect(defaultTwo[0]?.type === 'path' ? defaultTwo[0].commands.filter(c => c.kind === 'move').length : 0).toBe(2);

    const three = emitMark(chevronsMarkDefinition, { count: 3, spacing: 2.5 });
    expect(three).toMatchObject([
      {
        type: 'path',
        commands: [1, 3.5, 6].flatMap(x => [
          { kind: 'move', to: [x, 1.5] },
          { kind: 'line', to: [x + 3, 5] },
          { kind: 'line', to: [x, 8.5] },
        ]),
      },
    ]);
  });

  it.each([
    { side: 'left', start: [5, 9.25], startAngle: 90 },
    { side: 'right', start: [5, 0.75], startAngle: -90 },
    { side: 'top', start: [0.75, 5], startAngle: 180 },
    { side: 'bottom', start: [9.25, 5], startAngle: 0 },
  ])('halfCircle 在 $side 侧填充半圆并绘制完整外环', ({ side, start, startAngle }) => {
    expect(emitMark(halfCircleMarkDefinition, { side })).toMatchObject([
      {
        type: 'path',
        fill: '#38bdf8',
        commands: [
          { kind: 'move', to: start },
          { kind: 'arc', center: [5, 5], radius: 4.25, startAngle, endAngle: startAngle + 180 },
          { kind: 'close' },
        ],
      },
      { type: 'ellipse', fill: 'none', stroke: '#1e293b' },
    ]);
  });

  it('breakMark 支持 wave 与 zigzag 两种风格', () => {
    const wave = emitMark(breakMarkDefinition, { style: 'wave' });
    expect(wave[0]?.type === 'path' ? wave[0].commands.some(c => c.kind === 'cubic') : false).toBe(true);

    const zigzag = emitMark(breakMarkDefinition, { style: 'zigzag' });
    expect(zigzag[0]?.type === 'path' ? zigzag[0].commands.some(c => c.kind === 'cubic') : false).toBe(false);
    expect(zigzag[0]?.type === 'path' ? zigzag[0].commands.filter(c => c.kind === 'move').length : 0).toBe(2);
  });

  it('halfCircle 与 bullseye 经 Core 仅传 color 编译时外环描边可见（不退化为 none）', () => {
    const compiled = compileTestResult(
      markScene([
        { position: 0.3, shape: 'halfCircle', color: '#0891b2' },
        { position: 0.7, shape: 'bullseye', color: '#dc2626' },
      ]),
      { marks: [halfCircleMarkDefinition, bullseyeMarkDefinition] },
    );
    const pathGroup = firstGroup(compiled.scene.primitives);
    const markGroups = (pathGroup?.children ?? []).filter(
      (child): child is GroupPrimitive => child.type === 'group' && child.children.length > 0,
    );
    expect(markGroups).toHaveLength(2);
    const halfCircleRing = markGroups[0]?.children.find(child => child.type === 'ellipse');
    const bullseyeRing = markGroups[1]?.children.find(child => child.type === 'ellipse' && child.fill === 'none');
    expect(halfCircleRing).toMatchObject({ type: 'ellipse', fill: 'none', stroke: '#0891b2' });
    expect(bullseyeRing).toMatchObject({ type: 'ellipse', fill: 'none', stroke: '#dc2626' });
  });

  it('无参 mark 拒绝未知 params 字段，带参 mark 经 Core paramsSchema 拒绝非法值并附带精确路径', () => {
    const badCases: Array<{ definition: MarkDefinition; params: JsonObject; field?: string }> = [
      { definition: dashMarkDefinition, params: { extra: true } },
      { definition: openStarMarkDefinition, params: { rays: 5 } },
      { definition: triangleMarkDefinition, params: { foo: 1 } },
      { definition: ticksMarkDefinition, params: { count: 4 }, field: 'count' },
      { definition: ticksMarkDefinition, params: { angle: 90 }, field: 'angle' },
      { definition: ticksMarkDefinition, params: { spacing: 0 }, field: 'spacing' },
      { definition: chevronsMarkDefinition, params: { count: 0 }, field: 'count' },
      { definition: asteriskMarkDefinition, params: { rays: 5 }, field: 'rays' },
      { definition: halfCircleMarkDefinition, params: { side: 'center' }, field: 'side' },
      { definition: breakMarkDefinition, params: { style: 'dot' }, field: 'style' },
    ];

    for (const { definition, params, field } of badCases) {
      let caught: unknown;
      try {
        compileTestResult(markScene([{ position: 0.5, shape: definition.name, params }]), {
          marks: [definition],
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(Error);
      const err = caught as Error & { cause?: unknown };
      expect(err.message).toContain(definition.name);
      expect(err.message).toContain('marks[0].params');
      if (field !== undefined) expect(err.message).toContain(`.${field}`);
      expect(err.cause).toBeInstanceOf(ZodError);
    }
  });
});
