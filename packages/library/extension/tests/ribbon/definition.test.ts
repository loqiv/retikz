import type { IRScene, ScenePrimitive } from '@retikz/core';
import { visitSceneContent } from '@retikz/core';
import {
  extensionRibbonCapDefinitions,
  RetikzExtensionError,
  RetikzExtensionErrorCode,
  ribbonPathDefinition,
} from '@retikz/extension';
import { describe, expect, it } from 'vitest';

import { resolveEndpointCap } from '../../src/ribbon/geometry/caps';
import { resolveRibbonWidth } from '../../src/ribbon/resolve';
import { compileTestResult } from '../helpers/compilation';

const line = [
  { type: 'step' as const, kind: 'move' as const, to: [0, 0] as [number, number] },
  { type: 'step' as const, kind: 'line' as const, to: [10, 0] as [number, number] },
];

const compile = (path: Record<string, unknown>) =>
  compileTestResult({ version: 1, type: 'scene', children: [path] } as unknown as IRScene, {
    paths: [ribbonPathDefinition],
  }).scene;

describe('扩展功能区定义', () => {
  it('将主颜色映射到填充并保留明确的描边', () => {
    const scene = compile({
      type: 'path',
      kind: 'ribbon',
      kindOptions: { width: { kind: 'fixed', value: 4 }, sampling: { kind: 'fixed', samples: 2 } },
      children: line,
      style: { color: 'crimson', stroke: 'black' },
    });

    expect(scene.primitives.find(value => value.type === 'path')).toMatchObject({
      fill: 'crimson',
      stroke: 'black',
    });
  });

  it('在具体化中心线时忽略主体标记', () => {
    const scene = compile({
      type: 'path',
      kind: 'ribbon',
      kindOptions: { width: { kind: 'fixed', value: 4 }, sampling: { kind: 'fixed', samples: 2 } },
      marks: [{ position: 0.5, shape: 'missing' }],
      children: line,
    });

    const contents: Array<ScenePrimitive> = [];
    visitSceneContent(scene, primitive => {
      if (primitive.type !== 'group') contents.push(primitive);
    });
    expect(contents).toHaveLength(1);
    expect(contents[0]).toMatchObject({ type: 'path' });
  });

  it('从两个显式边界路径发出边界带', () => {
    const scene = compile({
      type: 'path',
      kind: 'ribbon',
      kindOptions: { mode: 'boundary', upper: line, lower: line.map(step => ({ ...step, to: [step.to[0], -2] })) },
    });

    expect(scene.primitives.find(value => value.type === 'path')).toMatchObject({ fill: 'currentColor' });
  });

  it('端帽与宽度剖面诊断区分未知注册 available 与参数 AuthoringInvalid 路径', () => {
    const capRegistry = new Map(extensionRibbonCapDefinitions.map(cap => [cap.name, cap]));
    const section = {
      center: [10, 0] as [number, number],
      left: [10, 2] as [number, number],
      right: [10, -2] as [number, number],
      axis: [0, -1] as [number, number],
      tangent: [1, 0] as [number, number],
      width: 4,
    };

    let unknownCapError: unknown;
    try {
      resolveEndpointCap({
        endpoint: 'end',
        section,
        cap: { name: 'missing-cap' },
        registry: capRegistry,
        round: v => v,
      });
    } catch (error) {
      unknownCapError = error;
    }
    expect(unknownCapError).toBeInstanceOf(RetikzExtensionError);
    expect((unknownCapError as RetikzExtensionError).code).toBe(RetikzExtensionErrorCode.ResolveInvalid);
    expect((unknownCapError as RetikzExtensionError).details.available).toContain('arc');

    let badCapParamsError: unknown;
    try {
      resolveEndpointCap({
        endpoint: 'end',
        section,
        cap: { name: 'arc', params: { center: [0, 0], radius: -3 } },
        registry: capRegistry,
        round: v => v,
      });
    } catch (error) {
      badCapParamsError = error;
    }
    expect(badCapParamsError).toBeInstanceOf(RetikzExtensionError);
    expect((badCapParamsError as RetikzExtensionError).code).toBe(RetikzExtensionErrorCode.AuthoringInvalid);
    expect((badCapParamsError as RetikzExtensionError).details.path).toBe('end.cap.params.radius');

    let unknownProfileError: unknown;
    try {
      resolveRibbonWidth({ kind: 'profile', name: 'missing-profile' }, new Map(), 'kindOptions.width');
    } catch (error) {
      unknownProfileError = error;
    }
    expect(unknownProfileError).toBeInstanceOf(RetikzExtensionError);
    expect((unknownProfileError as RetikzExtensionError).code).toBe(RetikzExtensionErrorCode.ResolveInvalid);
    expect((unknownProfileError as RetikzExtensionError).details.available).toEqual([]);
  });
});
