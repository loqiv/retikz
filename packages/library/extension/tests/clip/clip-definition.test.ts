import type { ClipDefinition, IRClip, IRScene, PathCommand } from '@retikz/core';
import { resolveCoreProviderDependencies } from '@retikz/core';
import {
  circleClipDefinition,
  compoundClipDefinition,
  ellipseClipDefinition,
  pathClipDefinition,
  pathClipProvider,
  polygonClipDefinition,
  extensionClipDefinitions,
  extensionClipProviders,
} from '@retikz/extension';
import { describe, expect, it } from 'vitest';

import { compileTestResult } from '../helpers/compilation';

const sceneOf = (clip: IRClip): IRScene => ({
  type: 'scene',
  version: 1,
  children: [{ type: 'scope', clip, children: [{ type: 'node', id: 'target', position: [2, 1] }] }],
});

const cases: ReadonlyArray<{
  kind: 'circle' | 'ellipse' | 'polygon' | 'path' | 'compound';
  clip: IRClip;
  definitions: ReadonlyArray<ClipDefinition>;
  commands: Array<PathCommand>;
  fillRule: 'nonzero' | 'evenodd';
}> = [
  {
    kind: 'circle',
    clip: { kind: 'circle', params: { cx: 2, cy: 3, r: 4 } },
    definitions: [circleClipDefinition],
    commands: [
      { kind: 'move', to: [6, 3] },
      { kind: 'arc', center: [2, 3], radius: 4, startAngle: 0, endAngle: 360 },
      { kind: 'close' },
    ],
    fillRule: 'nonzero',
  },
  {
    kind: 'ellipse',
    clip: { kind: 'ellipse', params: { cx: 2, cy: 3, rx: 4, ry: 5 } },
    definitions: [ellipseClipDefinition],
    commands: [
      { kind: 'move', to: [6, 3] },
      { kind: 'ellipseArc', center: [2, 3], radiusX: 4, radiusY: 5, startAngle: 0, endAngle: 360 },
      { kind: 'close' },
    ],
    fillRule: 'nonzero',
  },
  {
    kind: 'polygon',
    clip: {
      kind: 'polygon',
      params: {
        points: [
          [0, 0],
          [4, 0],
          [2, 3],
        ],
      },
    },
    definitions: [polygonClipDefinition],
    commands: [
      { kind: 'move', to: [0, 0] },
      { kind: 'line', to: [4, 0] },
      { kind: 'line', to: [2, 3] },
      { kind: 'close' },
    ],
    fillRule: 'nonzero',
  },
  {
    kind: 'path',
    clip: {
      kind: 'path',
      params: {
        commands: [
          { kind: 'move', to: [0, 0] },
          { kind: 'line', to: [3, 2] },
          { kind: 'quad', control: [5, 6], to: [8, 2] },
          { kind: 'cubic', control1: [7, 1], control2: [4, -2], to: [0, 0] },
        ],
        fillRule: 'evenodd',
      },
    },
    definitions: [pathClipDefinition],
    commands: [
      { kind: 'move', to: [0, 0] },
      { kind: 'line', to: [3, 2] },
      { kind: 'quad', control: [5, 6], to: [8, 2] },
      { kind: 'cubic', control1: [7, 1], control2: [4, -2], to: [0, 0] },
    ],
    fillRule: 'evenodd',
  },
  {
    kind: 'compound',
    clip: {
      kind: 'compound',
      params: {
        children: [
          { kind: 'circle', params: { cx: 2, cy: 3, r: 4 } },
          {
            kind: 'path',
            params: {
              commands: [
                { kind: 'move', to: [8, 8] },
                { kind: 'line', to: [9, 9] },
              ],
            },
          },
        ],
        fillRule: 'evenodd',
      },
    },
    definitions: [compoundClipDefinition, circleClipDefinition, pathClipDefinition],
    commands: [
      { kind: 'move', to: [6, 3] },
      { kind: 'arc', center: [2, 3], radius: 4, startAngle: 0, endAngle: 360 },
      { kind: 'close' },
      { kind: 'move', to: [8, 8] },
      { kind: 'line', to: [9, 9] },
    ],
    fillRule: 'evenodd',
  },
];

describe('扩展裁剪定义公共契约', () => {
  it('每种裁剪定义均提供 schema 与 lower', () => {
    for (const definition of extensionClipDefinitions) {
      expect(definition).toEqual(
        expect.objectContaining({
          schema: expect.anything(),
          lower: expect.any(Function),
        }),
      );
    }
  });

  it.each(cases)('仅注册裁剪定义即可生成 $kind 资源并绑定到目标组', testCase => {
    const scene = compileTestResult(sceneOf(testCase.clip), { clips: testCase.definitions }).scene;

    expect(scene.primitives).toMatchObject([
      {
        type: 'group',
        clipRef: scene.resources.clips[0].id,
        children: [{ id: 'target' }],
      },
    ]);
    expect(scene.resources).toEqual({
      paints: [],
      clips: [
        {
          kind: 'clip',
          id: expect.stringMatching(/^clip-[0-9a-f]+$/),
          path: { commands: testCase.commands, fillRule: testCase.fillRule },
        },
      ],
    });
  });
});

describe('扩展裁剪提供者图', () => {
  it('裁剪提供者无需依赖，可按公开 kind 注册', () => {
    expect(extensionClipDefinitions.map(definition => definition.kind)).toEqual(cases.map(item => item.kind));
    expect(extensionClipProviders.every(provider => (provider.dependencies ?? []).length === 0)).toBe(true);
  });

  it('从完整目录中只解析请求的 path 裁剪定义', () => {
    const definitions = resolveCoreProviderDependencies({
      contributions: [{ roots: [pathClipProvider.key], providers: extensionClipProviders }],
    });

    expect(definitions).toEqual({ clips: [pathClipDefinition] });
  });
});
