import type { GroupPrimitive, IRChild } from '@retikz/core';
import { resolveCoreProviderDependencies } from '@retikz/core';
import { pathClipDefinition, pathClipProvider } from '@retikz/extension';
import { describe, expect, it } from 'vitest';

import { createSurface, surfaceDefinition, surfaceProvider, surfaceProviderContribution } from '../../src/presentation';
import { compileTestResult } from '../helpers/compilation';
import { groupsOf, pathsOf } from '../helpers/scene-primitives';

const node: IRChild = {
  type: 'node',
  id: 'content',
  position: [0, 0],
  style: { fill: '#cbd5e1', stroke: 'none' },
  layout: { minimumSize: { width: 20, height: 10 }, padding: 0, margin: 0 },
};

describe('Surface 外观、裁剪与 Scope 身份契约', () => {
  it('通过 surfaceProviderContribution 解析路径裁剪依赖并正常编译', () => {
    const definitions = resolveCoreProviderDependencies({
      contributions: [surfaceProviderContribution],
    });
    const surface = createSurface({
      id: 'provider-surface',
      child: { type: 'coordinate', id: 'origin', position: [0, 0] },
      overflow: 'clip',
      cornerRadius: 4,
    });

    expect(surfaceProviderContribution.roots).toEqual([surfaceProvider.key]);
    expect(surfaceProviderContribution.providers).toEqual([surfaceProvider, pathClipProvider]);
    expect(definitions).toEqual({ composites: [surfaceDefinition], clips: [pathClipDefinition] });
    expect(() =>
      compileTestResult({ type: 'scene', version: 1, children: [surface] }, { ...definitions, padding: 0 }),
    ).not.toThrow();
  });

  it('背景、隔离内容与边框按固定图层排布，圆角受短边一半限制且不改变分配', () => {
    const surface = createSurface({
      id: 'surface-root',
      child: node,
      padding: 2,
      background: { fill: '#f8fafc', opacity: { fill: 0.75 } },
      border: { stroke: '#0f172a', strokeWidth: 4 },
      cornerRadius: 99,
    });
    const result = compileTestResult(
      { type: 'scene', version: 1, children: [surface] },
      { composites: [surfaceDefinition], clips: [pathClipDefinition], padding: 0 },
    );
    const root = groupsOf(result.scene.primitives).find(group => group.id === 'surface-root');
    const paths = pathsOf(root?.children ?? []);

    expect(root?.children.map(child => child.type)).toEqual(['path', 'group', 'path']);
    expect(paths).toHaveLength(2);
    expect(paths[0]).toMatchObject({ fill: '#f8fafc', fillOpacity: 0.75, stroke: 'none' });
    expect(paths[1]).toMatchObject({ stroke: '#0f172a', strokeWidth: 4, fill: 'none' });
    expect(paths.flatMap(path => path.commands).filter(command => command.kind === 'arc')).toEqual(
      expect.arrayContaining([expect.objectContaining({ radius: 7 })]),
    );
    expect(result.scene.layout).toEqual({ x: 0, y: 0, width: 24, height: 14 });
  });

  it('仅对内容层施加圆角裁剪，同时保留根部外部裁剪', () => {
    const surface = createSurface({
      id: 'clipped-surface',
      child: node,
      overflow: 'clip',
      cornerRadius: 4,
      background: { fill: '#fff' },
      border: { stroke: '#000' },
      clip: { kind: 'rect', params: { x: 1, y: 1, width: 18, height: 8 } },
    });
    const result = compileTestResult(
      { type: 'scene', version: 1, children: [surface] },
      { composites: [surfaceDefinition], clips: [pathClipDefinition], padding: 0 },
    );
    const root = groupsOf(result.scene.primitives).find(group => group.id === 'clipped-surface');
    const content = root?.children.find((child): child is GroupPrimitive => child.type === 'group');
    const clipResources = result.scene.resources.clips;

    expect(root?.clipRef).toBeDefined();
    expect(content?.clipRef).toBeDefined();
    expect(content?.clipRef).not.toBe(root?.clipRef);
    expect(root?.children.filter(child => child.type === 'path').every(path => !('clipRef' in path))).toBe(true);
    expect(clipResources).toHaveLength(2);
    expect(clipResources.find(resource => resource.id === content?.clipRef)?.path).toMatchObject({
      fillRule: 'nonzero',
      commands: expect.any(Array),
    });
  });

  it('具名 Surface 的外部锚点引用包含 padding 与空白分配区域', () => {
    const surface = createSurface({
      id: 'panel',
      padding: { top: 4, right: 10, bottom: 6, left: 2 },
      child: node,
    });
    const result = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          surface,
          {
            type: 'path',
            meta: { external: true },
            children: [
              { type: 'step', kind: 'move', to: [100, 0] },
              { type: 'step', kind: 'line', to: { id: 'panel', anchor: 'right' } },
            ],
          },
        ],
      },
      { composites: [surfaceDefinition], padding: 0 },
    );
    const line = pathsOf(result.scene.primitives).find(path => path.meta?.external === true);
    // width = 2 + 20 + 10 = 32, height = 4 + 10 + 6 = 20 => right anchor = [32, 10]
    expect(line?.commands.at(-1)).toEqual({ kind: 'line', to: [32, 10] });
  });

  it('应用完整外部 Scope 属性且只变换一次，同时保留内部样式继承', () => {
    const surface = createSurface({
      id: 'styled-surface',
      child: node,
      border: { stroke: '#000' },
      transforms: [{ kind: 'translate', x: 10, y: 20 }],
      meta: { owner: 'standard' },
      animations: [
        {
          property: 'opacity',
          duration: 100,
          keyframes: [
            { at: 0, value: 0 },
            { at: 1, value: 1 },
          ],
        },
      ],
      defaults: { path: { style: { strokeWidth: 3 } } },
    });
    const result = compileTestResult(
      { type: 'scene', version: 1, children: [surface] },
      { composites: [surfaceDefinition], clips: [pathClipDefinition], padding: 0 },
    );
    const root = groupsOf(result.scene.primitives).find(group => group.id === 'styled-surface');
    const border = pathsOf(root?.children ?? []).find(path => path.stroke !== undefined);

    expect(root).toMatchObject({
      id: 'styled-surface',
      meta: { owner: 'standard' },
      transforms: [{ kind: 'translate', x: 10, y: 20 }],
    });
    expect(root?.animations).toHaveLength(1);
    expect(border?.strokeWidth).toBe(3);
    expect(result.scene.layout).toEqual({ x: 10, y: 20, width: 20, height: 10 });
  });

  it('高 zIndex 子级保持隔离在背景与边框之间，退化子分配生成有限圆角裁剪路径', () => {
    const isolated = createSurface({
      id: 'isolated-surface',
      child: { ...node, zIndex: 99 },
      background: { fill: '#fff' },
      border: { stroke: '#000' },
    });
    const isolatedResult = compileTestResult(
      { type: 'scene', version: 1, children: [isolated] },
      { composites: [surfaceDefinition], padding: 0 },
    );
    const root = groupsOf(isolatedResult.scene.primitives).find(group => group.id === 'isolated-surface');
    expect(root?.children.map(child => child.type)).toEqual(['path', 'group', 'path']);

    const degenerate = createSurface({
      id: 'degenerate-surface',
      child: { type: 'coordinate', id: 'origin', position: [0, 0] },
      overflow: 'clip',
      cornerRadius: 10,
    });
    const clippedResult = compileTestResult(
      { type: 'scene', version: 1, children: [degenerate] },
      { composites: [surfaceDefinition], clips: [pathClipDefinition], padding: 0 },
    );
    const clip = clippedResult.scene.resources.clips[0];
    expect(clip.path).toMatchObject({ fillRule: 'nonzero', commands: expect.any(Array) });
    expect(clip.path.commands.length).toBeGreaterThan(0);
    let coordinates = 0;
    const checkFinite = (value: unknown): void => {
      if (typeof value === 'number') {
        coordinates++;
        expect(Number.isFinite(value)).toBe(true);
      } else if (value && typeof value === 'object') Object.values(value).forEach(checkFinite);
    };
    checkFinite(clip.path.commands);
    expect(coordinates).toBeGreaterThan(0);
  });
});
