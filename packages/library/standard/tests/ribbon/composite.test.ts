import { commandEndpoint, resolveCoreProviderDependencies, transformsToMatrix } from '@retikz/core';
import type { IRChild } from '@retikz/core';
import { applyAffine } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import { createRibbon, ribbonDefinition, ribbonProvider } from '../../src/ribbon';
import type { InputRibbonConfig } from '../../src/ribbon';
import { compileTestResult } from '../helpers/compilation';
import { flatPrimitives, groupsOf, leafPrimitives, pathsOf, textsOf } from '../helpers/scene-primitives';
import { fullScopeProps } from '../helpers/scope-props';

const base = {
  start: [0, 0],
  end: [100, 0],
  width: 20,
  curve: 'line',
} satisfies InputRibbonConfig;
const resolved = resolveCoreProviderDependencies({
  contributions: [{ roots: [ribbonProvider.key], providers: [ribbonProvider] }],
});

const compile = (...children: Array<IRChild>) =>
  compileTestResult({ type: 'scene', version: 1, children }, { ...resolved, padding: 0 }).scene;

/** 按 `move` 命令拆分单条多子路径的描边命令列表 */
const splitSubpaths = <T extends { kind: string }>(commands: ReadonlyArray<T>): Array<Array<T>> => {
  const groups: Array<Array<T>> = [];
  for (const command of commands) {
    if (command.kind === 'move') groups.push([command]);
    else groups.at(-1)?.push(command);
  }
  return groups;
};

describe('RB-12 流带注册、外观与宿主透传', () => {
  it('按需注册后仅绘制一个有填充、无描边的闭合轮廓', () => {
    expect(resolved.composites).toEqual([ribbonDefinition]);
    const scene = compile(createRibbon(base));
    const paths = pathsOf(scene.primitives);
    expect(leafPrimitives(scene.primitives)).toEqual(paths);
    expect(paths).toHaveLength(1);
    expect(paths[0].fill).toBeDefined();
    expect(paths[0].fill).not.toBe('none');
    expect(paths[0].stroke).toBe('none');
    expect(paths[0].commands.at(-1)).toEqual({ kind: 'close' });
    const invisible = compile(createRibbon({ ...base, strokeSides: 'edges', style: { stroke: 'none' } }));
    expect(pathsOf(invisible.primitives)).toHaveLength(1);
    const invisibleCaps = compile(createRibbon({ ...base, strokeSides: 'caps', style: { stroke: 'none' } }));
    expect(pathsOf(invisibleCaps.primitives)).toHaveLength(1);
  });

  it('默认整圈描边，edges 与 caps 分别以单条多子路径描边开放侧边与首尾圆头端帽', () => {
    const input = {
      ...base,
      start: { position: [0, 0], cap: 'round' },
      end: { position: [100, 0], cap: 'round' },
      style: { fill: '#fab123', stroke: '#234567', strokeWidth: 3 },
    } satisfies InputRibbonConfig;
    const all = pathsOf(compile(createRibbon(input)).primitives);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject(input.style);
    const paths = pathsOf(compile(createRibbon({ ...input, strokeSides: 'edges' })).primitives);
    expect(paths).toHaveLength(2);
    const [fill, edgeStroke] = paths;
    expect(fill).toMatchObject({ fill: input.style.fill, stroke: 'none', commands: all[0].commands });
    expect(edgeStroke).toMatchObject({ fill: 'none', stroke: input.style.stroke, strokeWidth: 3 });
    const edges = splitSubpaths(edgeStroke.commands);
    expect(edges).toHaveLength(2);
    const heights = edges.map(edge => {
      expect(edge[0].kind).toBe('move');
      expect(edge.slice(1).every(command => command.kind === 'line')).toBe(true);
      const vertices = edge.map(commandEndpoint).filter(p => p !== null);
      const xs = vertices.map(p => p[0]);
      expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, 100]);
      expect(new Set(vertices.map(p => p[1])).size).toBe(1);
      return vertices[0][1];
    });
    expect(heights.sort((a, b) => a - b)).toEqual([-10, 10]);

    const capPaths = pathsOf(compile(createRibbon({ ...input, strokeSides: 'caps' })).primitives);
    expect(capPaths).toHaveLength(2);
    const [capFill, capStroke] = capPaths;
    expect(capFill).toMatchObject({ fill: input.style.fill, stroke: 'none', commands: all[0].commands });
    expect(capStroke).toMatchObject({ fill: 'none', stroke: input.style.stroke, strokeWidth: 3 });
    const [startCap, endCap] = splitSubpaths(capStroke.commands);
    expect([startCap, endCap].every(Boolean)).toBe(true);
    for (const cap of [startCap, endCap]) {
      expect(cap.map(command => command.kind)).toEqual(['move', 'arc']);
    }
    expect(commandEndpoint(startCap[0])).toEqual([expect.closeTo(0), expect.closeTo(10)]);
    expect(commandEndpoint(startCap[1])).toEqual([expect.closeTo(0), expect.closeTo(-10)]);
    expect(commandEndpoint(endCap[0])).toEqual([expect.closeTo(100), expect.closeTo(-10)]);
    expect(commandEndpoint(endCap[1])).toEqual([expect.closeTo(100), expect.closeTo(10)]);
  });

  it('strokeSides: caps 只描首尾端帽，支持平口与对齐箭头并保留作用域描边继承', () => {
    const scene = compile({
      type: 'scope',
      defaults: { path: { style: { stroke: '#234567', strokeWidth: 2 } } },
      children: [
        createRibbon({
          ...base,
          start: { position: [0, 0], cap: 'flat' },
          end: { position: [100, 0], cap: { kind: 'arrow', length: 20, wing: 30, tip: 'align' } },
          strokeSides: 'caps',
          style: { fill: '#fab123' },
        }),
      ],
    });
    const paths = pathsOf(scene.primitives);
    expect(paths).toHaveLength(2);
    const [fill, capStroke] = paths;
    expect(fill).toMatchObject({ fill: '#fab123', stroke: 'none' });
    expect(capStroke).toMatchObject({ fill: 'none', stroke: '#234567', strokeWidth: 2 });
    const [startCap, endCap] = splitSubpaths(capStroke.commands);
    expect(startCap.map(commandEndpoint)).toEqual([
      [0, 10],
      [0, -10],
    ]);
    expect(endCap.map(commandEndpoint)).toEqual([
      [80, -10],
      [80, -15],
      [100, 0],
      [80, 15],
      [80, 10],
    ]);
  });

  it('端点阶跃只在填充轮廓闭合，两条开放描边均止于带身', () => {
    const [fill, edgeStroke] = pathsOf(
      compile(
        createRibbon({
          ...base,
          width: {
            interpolation: 'step',
            stops: [
              { offset: 0, width: 20 },
              { offset: 1, width: 40 },
            ],
          },
          style: { stroke: 'red' },
          strokeSides: 'edges',
        }),
      ).primitives,
    );
    expect(fill.commands.map(commandEndpoint)).toEqual(
      expect.arrayContaining([
        [100, -20],
        [100, 20],
      ]),
    );
    expect(splitSubpaths(edgeStroke.commands).map(side => side.map(commandEndpoint))).toEqual([
      [
        [0, -10],
        [100, -10],
      ],
      [
        [100, 10],
        [0, 10],
      ],
    ]);

    // 同一末端阶跃场景下 strokeSides: 'caps' 包含阶跃肩部，使 edges ∪ caps 覆盖完整轮廓
    const [, capStroke] = pathsOf(
      compile(
        createRibbon({
          ...base,
          start: { position: [0, 0], width: 40 },
          end: { position: [100, 0], width: 0 },
          width: { interpolation: 'step' },
          style: { stroke: 'red' },
          strokeSides: 'caps',
        }),
      ).primitives,
    );
    const [startCap, endCap] = splitSubpaths(capStroke.commands);
    expect(startCap.map(commandEndpoint)).toEqual([
      [0, 20],
      [0, -20],
    ]);
    expect(endCap.map(commandEndpoint)).toEqual([
      [100, -20],
      [100, 0],
      [100, 0],
      [100, 20],
    ]);
  });

  it('斜带末端阶跃沿竖直截口闭合，开放侧边不越界也不描出阶跃', () => {
    const [fill, edgeStroke] = pathsOf(
      compile(
        createRibbon({
          ...base,
          start: { position: [0, 0], direction: 'vertical' },
          end: { position: [100, 100], direction: 'vertical' },
          width: {
            value: 20,
            interpolation: 'step',
            stops: [{ offset: 1, width: 40 }],
          },
          strokeSides: 'edges',
          style: { stroke: 'red' },
        }),
      ).primitives,
    );
    const half = 10 * Math.SQRT2;
    const cut = (offset: number) => [100, expect.closeTo(100 + offset * half, 2)];
    expect(fill.commands.map(commandEndpoint)).toEqual([
      [0, expect.closeTo(-half, 2)],
      cut(-1),
      cut(-2),
      cut(2),
      cut(1),
      [0, expect.closeTo(half, 2)],
      [0, expect.closeTo(-half, 2)],
      null,
    ]);
    expect(splitSubpaths(edgeStroke.commands).map(side => side.map(commandEndpoint))).toEqual([
      [[0, expect.closeTo(-half, 2)], cut(-1)],
      [cut(1), [0, expect.closeTo(half, 2)]],
    ]);
  });

  it.each(['light', 'dark'] as const)('在 %s 主题下默认填充与带内文字形成对比，前景色带底改用背景色文字', mode => {
    const fill = mode === 'light' ? '#09090B' : '#FAFAFA';
    const rgbFill = mode === 'light' ? 'rgb(9, 9, 11)' : 'rgb(250, 250, 250)';
    const scene = compileTestResult(
      {
        type: 'scene',
        version: 1,
        theme: { mode },
        children: [
          createRibbon({ ...base, label: { text: 'Flow' } }),
          createRibbon({ ...base, style: { fill: '$color.foreground.primary' }, label: { text: 'Inverse' } }),
          createRibbon({ ...base, style: { fill }, label: { text: 'Literal' } }),
          createRibbon({ ...base, style: { fill: rgbFill }, label: { text: 'RgbLiteral' } }),
          createRibbon({ ...base, style: { fill }, label: { text: 'Explicit', textColor: '#123456' } }),
        ],
      },
      { ...resolved, padding: 0 },
    ).scene;
    const [subtle, primary] = pathsOf(scene.primitives);
    const [normal, inverse, literal, rgbLiteral, explicit] = textsOf(scene.primitives);
    expect(subtle.fill).toBe(mode === 'light' ? '#e4e4e7' : '#27272a');
    expect(normal.fill).toBe(primary.fill);
    expect(normal.fill).not.toBe(subtle.fill);
    expect(inverse.fill).toBe(mode === 'light' ? '#ffffff' : '#09090b');
    expect(literal.fill).toBe(inverse.fill);
    expect(rgbLiteral.fill).toBe(inverse.fill);
    expect(explicit.fill).toBe('#123456');
  });

  it('作用域描边控制开放侧边，显式 none 可关闭，带身主色参与标签数值混色', () => {
    const scene = compile({
      type: 'scope',
      defaults: { path: { style: { stroke: '#123456', fill: '#abcdef' } } },
      children: [
        createRibbon({
          ...base,
          style: { color: '#336699' },
          strokeSides: 'edges',
          label: { text: 'Tint', textColor: 0.5 },
        }),
        createRibbon({ ...base, style: { stroke: 'none', fill: 'red' }, strokeSides: 'edges' }),
      ],
    });
    expect(pathsOf(scene.primitives).map(({ fill, stroke }) => [fill, stroke])).toEqual([
      ['#abcdef', 'none'],
      ['none', '#123456'],
      ['red', 'none'],
    ]);
    expect(textsOf(scene.primitives)[0].fill).toBe('#99b3cc');
  });

  it('身份、元数据和动画只归属整体，旋转缩放围绕轮廓中心且 zIndex 改变同级绘制顺序', () => {
    const ribbon = createRibbon({
      ...base,
      id: 'flow',
      meta: { row: 7 },
      animations: fullScopeProps.animations,
      zIndex: 5,
      rotate: 90,
      scale: 1.5,
      style: { fill: '#123456' },
    });
    const scene = compile(ribbon, createRibbon({ ...base, id: 'below', zIndex: 2, style: { fill: '#abcdef' } }));
    expect(pathsOf(scene.primitives).map(path => path.fill)).toEqual(['#abcdef', '#123456']);
    const hosts = groupsOf(scene.primitives).filter(group => group.id === 'flow');
    expect(hosts).toHaveLength(1);
    const [host] = hosts;
    expect(host).toMatchObject({ meta: ribbon.meta, animations: ribbon.animations });
    expect(
      flatPrimitives(host.children).some(
        child => child.id === 'flow' || child.animations?.length || child.meta?.row === 7,
      ),
    ).toBe(false);
    const matrix = transformsToMatrix(host.transforms ?? []);
    expect(applyAffine(matrix, [50, 0])).toEqual([expect.closeTo(50), expect.closeTo(0)]);
    expect(applyAffine(matrix, [100, 0])).toEqual([expect.closeTo(50), expect.closeTo(75)]);
    expect(applyAffine(matrix, [50, 10])).toEqual([expect.closeTo(35), expect.closeTo(0)]);
  });

  it('只绘制的流带仍输出图元且禁用指针命中，不扩大同级布局', () => {
    const anchor = createRibbon(base);
    const overlay = createRibbon({
      ...base,
      start: [300, 0],
      end: [400, 0],
      paintOnly: true,
      pointerEvents: 'none',
    });
    const scene = compile(anchor, overlay);
    expect(scene.layout).toEqual(compile(anchor).layout);
    expect(pathsOf(scene.primitives)).toHaveLength(2);
    expect(groupsOf(scene.primitives)).toContainEqual(
      expect.objectContaining({ paintOnly: true, pointerEvents: 'none' }),
    );
  });
});
