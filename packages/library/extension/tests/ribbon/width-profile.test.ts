import type { IRScene, PathCommand, PathPrimitive, ScenePrimitive } from '@retikz/core';
import { createRibbonPathDefinition, defineRibbonWidthProfile, ribbonPathDefinition } from '@retikz/extension';
import { describe, expect, it } from 'vitest';

import { widthFunction } from '../../src/ribbon/geometry/width';
import { compileTestResult } from '../helpers/compilation';

const scene = (children: IRScene['children']): IRScene => ({
  version: 1,
  type: 'scene',
  children,
});

const flattenPrims = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> =>
  primitives.flatMap(primitive =>
    primitive.type === 'group' ? [primitive, ...flattenPrims(primitive.children)] : [primitive],
  );

const firstPathPrim = (primitives: Array<ScenePrimitive>): PathPrimitive => {
  const prim = flattenPrims(primitives).find((item): item is PathPrimitive => item.type === 'path');
  if (prim === undefined) throw new Error('Expected a path primitive.');
  return prim;
};

const commandPoint = (command: PathCommand): [number, number] => {
  if (!('to' in command)) throw new Error(`Expected a point command, got ${command.kind}.`);
  return command.to;
};

const compileToRibbonScene = (input: IRScene, options: Parameters<typeof compileTestResult>[1] = {}) => {
  const supplied = options.paths ?? [];
  const ribbonDefinition = supplied.find(definition => definition.name === 'ribbon') ?? ribbonPathDefinition;

  return compileTestResult(input, {
    ...options,
    paths: [ribbonDefinition, ...supplied.filter(definition => definition.name !== 'ribbon')],
  });
};

describe('Ribbon 宽度轮廓', () => {
  it('独立宽度采样保留端点零值并按控制点线性插值', () => {
    const sample = widthFunction(
      {
        width: {
          kind: 'stops',
          interpolation: 'linear',
          stops: [
            { offset: 0.25, value: 0 },
            { offset: 0.75, value: 8 },
          ],
        },
      },
      20,
    );

    expect([sample(0), sample(0.5), sample(1)]).toEqual([0, 4, 8]);

    const extreme = widthFunction(
      {
        width: {
          kind: 'stops',
          interpolation: 'linear',
          stops: [
            { offset: 0, value: 3 * 2 ** 970 },
            { offset: 0.5, value: Number.MAX_VALUE },
            { offset: 1, value: 8 },
          ],
        },
      },
      20,
    );
    expect(extreme(0.5)).toBe(Number.MAX_VALUE);
  });

  it('内置 bulge 在两端取基底宽度、中点取峰值', () => {
    const compiled = compileToRibbonScene(
      scene([
        {
          type: 'path',
          kind: 'ribbon',
          kindOptions: {
            width: { kind: 'profile', name: 'bulge', params: { base: 4, peak: 12 } },
            sampling: { kind: 'fixed', samples: 3 },
          },
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [10, 0] },
          ],
        },
      ]),
      { padding: 0 },
    ).scene;
    const prim = firstPathPrim(compiled.primitives);

    expect(prim.commands).toMatchObject([
      { kind: 'move', to: [0, 2] },
      { kind: 'cubic', to: [5, 6] },
      { kind: 'cubic', to: [10, 2] },
      { kind: 'line', to: [10, -2] },
      { kind: 'cubic', to: [5, -6] },
      { kind: 'cubic', to: [0, -2] },
      { kind: 'close' },
    ]);
  });

  it('构建配置注册表一次，并在定义创建时拒绝官方名称冲突', () => {
    const duplicateBulge = defineRibbonWidthProfile({
      name: 'bulge',
      widthAt: () => 4,
    });

    expect(() => createRibbonPathDefinition({ profiles: [duplicateBulge] })).toThrow(/defined more than once/);
  });

  it('凸出峰等于基底且峰小于基底', () => {
    const commandsFor = (base: number, peak: number): Array<PathCommand> =>
      firstPathPrim(
        compileToRibbonScene(
          scene([
            {
              type: 'path',
              kind: 'ribbon',
              kindOptions: {
                width: { kind: 'profile', name: 'bulge', params: { base, peak } },
                sampling: { kind: 'fixed', samples: 3 },
              },
              children: [
                { type: 'step', kind: 'move', to: [0, 0] },
                { type: 'step', kind: 'line', to: [10, 0] },
              ],
            },
          ]),
          { padding: 0 },
        ).scene.primitives,
      ).commands;

    expect(commandsFor(6, 6)[1]).toMatchObject({ kind: 'cubic', to: [5, 3] });
    expect(commandsFor(12, 4)[1]).toMatchObject({ kind: 'cubic', to: [5, 2] });
  });

  it('凸起拒绝负基值或峰值', () => {
    expect(
      () =>
        compileToRibbonScene(
          scene([
            {
              type: 'path',
              kind: 'ribbon',
              kindOptions: { width: { kind: 'profile', name: 'bulge', params: { base: -1, peak: 12 } } },
              children: [
                { type: 'step', kind: 'move', to: [0, 0] },
                { type: 'step', kind: 'line', to: [10, 0] },
              ],
            },
          ]),
        ).scene,
    ).toThrow();

    expect(
      () =>
        compileToRibbonScene(
          scene([
            {
              type: 'path',
              kind: 'ribbon',
              kindOptions: { width: { kind: 'profile', name: 'bulge', params: { base: 4, peak: -1 } } },
              children: [
                { type: 'step', kind: 'move', to: [0, 0] },
                { type: 'step', kind: 'line', to: [10, 0] },
              ],
            },
          ]),
        ).scene,
    ).toThrow();
  });

  it.each([
    { maxSamples: 8, samples: 5 },
    { maxSamples: 3, samples: 3 },
  ])('自适应采样受 maxSamples=$maxSamples 限制并保持左对齐', ({ maxSamples, samples }) => {
    const compiled = compileToRibbonScene(
      scene([
        {
          type: 'path',
          kind: 'ribbon',
          kindOptions: {
            width: { kind: 'profile', name: 'bulge', params: { base: 4, peak: 12 } },
            sampling: { kind: 'adaptive', tolerance: 5, maxSamples },
            align: 'left',
          },
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [20, 0] },
          ],
        },
      ]),
      { padding: 0 },
    ).scene;
    const prim = firstPathPrim(compiled.primitives);

    // 两侧各 samples 个点，最后一条命令闭合轮廓。
    expect(prim.commands).toHaveLength(2 * samples + 1);
    expect(commandPoint(prim.commands[0])).toEqual([0, 4]);
    expect(commandPoint(prim.commands[(samples - 1) / 2])).toEqual([10, 12]);
    expect(commandPoint(prim.commands[samples - 1])).toEqual([20, 4]);
    expect(commandPoint(prim.commands[2 * samples - 1])).toEqual([0, 0]);
    expect(prim.commands.at(-1)).toEqual({ kind: 'close' });
  });

  it.each([
    { interpolation: 'linear', width: 8 },
    { interpolation: 'smooth', width: 6.5 },
  ] as const)('stops 在四分之一处按 $interpolation 插值', ({ interpolation, width }) => {
    const compiled = compileToRibbonScene(
      scene([
        {
          type: 'path',
          kind: 'ribbon',
          kindOptions: {
            width: {
              kind: 'stops',
              interpolation,
              stops: [
                { offset: 0, value: 4 },
                { offset: 1, value: 20 },
              ],
            },
            sampling: { kind: 'fixed', samples: 5 },
            align: 'left',
          },
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [20, 0] },
          ],
        },
      ]),
    );
    const path = firstPathPrim(compiled.scene.primitives);
    expect(commandPoint(path.commands[1])).toEqual([5, width]);
  });
});
