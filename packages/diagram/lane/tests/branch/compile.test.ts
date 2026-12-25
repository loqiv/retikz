import type { IRScene } from '@retikz/core';
import { resolveCoreProviderDependencies } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { RetikzLaneError, RetikzLaneErrorCode } from '../../src';
import { BranchDiagramSchema, createBranchDiagramProviderContribution } from '../../src/branch';
import { resolveBranchDiagram } from '../../src/branch/resolve';
import { compileTestResult, compileTestResultWithArtifacts } from '../helpers/compilation';

const compile = (source: Record<string, unknown>) =>
  compileTestResultWithArtifacts(
    {
      version: 1,
      type: 'scene',
      children: [BranchDiagramSchema.parse({ namespace: 'lane', type: 'branch', ...source })],
    },
    {
      ...resolveCoreProviderDependencies({ contributions: [createBranchDiagramProviderContribution()] }),
      padding: 0,
      measureText: text => ({ width: text.length * 8, height: 10, ascent: 8, descent: 2 }),
    },
  );

describe('分支编译', () => {
  it('共用段比较有效外观：省略与显式默认一致、继承覆盖冲突与声明顺序无关', () => {
    const compilePair = (
      firstStyle: Record<string, unknown> | undefined,
      secondStyle: Record<string, unknown> | undefined,
      defaults?: Record<string, unknown>,
    ) =>
      compile({
        ...(defaults === undefined ? {} : { defaults }),
        nodes: [{ id: 'a' }, { id: 'b' }],
        branches: [
          { id: 'first', nodes: ['a', 'b'], ...(firstStyle === undefined ? {} : { style: firstStyle }) },
          { id: 'second', nodes: ['a', 'b'], ...(secondStyle === undefined ? {} : { style: secondStyle }) },
        ],
      });

    // 无额外默认值时，省略 style 与显式 Core 默认 dashOffset: 0 有效外观一致（与分支声明顺序无关）
    const omittedFirst = compilePair(undefined, { dashOffset: 0 });
    const explicitFirst = compilePair({ dashOffset: 0 }, undefined);
    expect(omittedFirst.scene).toEqual(explicitFirst.scene);

    // 存在 Scope defaults 继承值时，省略 style 继承 dashOffset: 4，显式 dashOffset: 0 构成覆盖冲突
    const inheritedDefaults = { path: { style: { dashOffset: 4 } } };
    expect(() => compilePair(undefined, { dashOffset: 0 }, inheritedDefaults)).toThrow(/conflict/i);
    expect(() => compilePair({ dashOffset: 0 }, undefined, inheritedDefaults)).toThrow(/conflict/i);
    // 显式写出与继承值相同的 dashOffset: 4 时有效外观一致
    expect(() => compilePair(undefined, { dashOffset: 4 }, inheritedDefaults)).not.toThrow();
    expect(() => compilePair({ dashOffset: 4 }, undefined, inheritedDefaults)).not.toThrow();

    // 父级 Scope 继承的 path defaults 同样参与共用段外观冲突判定
    const compileInParentScope = (
      firstStyle: Record<string, unknown> | undefined,
      secondStyle: Record<string, unknown> | undefined,
    ) =>
      compileTestResultWithArtifacts(
        {
          version: 1,
          type: 'scene',
          children: [
            {
              type: 'scope',
              defaults: inheritedDefaults,
              children: [
                BranchDiagramSchema.parse({
                  namespace: 'lane',
                  type: 'branch',
                  nodes: [{ id: 'a' }, { id: 'b' }],
                  branches: [
                    { id: 'first', nodes: ['a', 'b'], ...(firstStyle === undefined ? {} : { style: firstStyle }) },
                    { id: 'second', nodes: ['a', 'b'], ...(secondStyle === undefined ? {} : { style: secondStyle }) },
                  ],
                }),
              ],
            },
          ],
        },
        {
          ...resolveCoreProviderDependencies({ contributions: [createBranchDiagramProviderContribution()] }),
          padding: 0,
          measureText: text => ({ width: text.length * 8, height: 10, ascent: 8, descent: 2 }),
        },
      );

    expect(() => compileInParentScope(undefined, { dashOffset: 0 })).toThrow(/conflict/i);
    expect(() => compileInParentScope({ dashOffset: 0 }, undefined)).toThrow(/conflict/i);
    expect(() => compileInParentScope(undefined, { dashOffset: 4 })).not.toThrow();
    expect(() => compileInParentScope({ dashOffset: 4 }, undefined)).not.toThrow();
  });

  it('共用段支持宿主注册的自定义 PatternDefinition 而不依赖静态内置注册表', () => {
    const customPattern = {
      name: 'custom-hatch',
      emit: () => [
        {
          type: 'path' as const,
          commands: [
            { kind: 'move' as const, to: [0, 0] as [number, number] },
            { kind: 'line' as const, to: [4, 4] as [number, number] },
          ],
          stroke: '#2563eb',
        },
      ],
    };
    const result = compileTestResultWithArtifacts(
      {
        version: 1,
        type: 'scene',
        children: [
          BranchDiagramSchema.parse({
            namespace: 'lane',
            type: 'branch',
            nodes: [{ id: 'a' }, { id: 'b' }],
            branches: [
              { id: 'first', nodes: ['a', 'b'], style: { stroke: { kind: 'pattern', shape: 'custom-hatch' } } },
              { id: 'second', nodes: ['a', 'b'], style: { stroke: { kind: 'pattern', shape: 'custom-hatch' } } },
            ],
          }),
        ],
      },
      {
        ...resolveCoreProviderDependencies({ contributions: [createBranchDiagramProviderContribution()] }),
        patterns: [customPattern],
        padding: 0,
        measureText: text => ({ width: text.length * 8, height: 10, ascent: 8, descent: 2 }),
      },
    );

    expect(result.scene.primitives.length).toBeGreaterThan(0);
  });

  it('共用段比较真正绘制的虚线，不因次序改变外观', () => {
    const render = (patterns: Array<Array<number>>) =>
      compile({
        nodes: [{ id: 'a' }, { id: 'b' }],
        branches: patterns.map((dashPattern, i) => ({ id: String(i), nodes: ['a', 'b'], style: { dashPattern } })),
      });
    expect(() =>
      render([
        [3, 2],
        [8, 4],
      ]),
    ).toThrow(/conflict/i);
    expect(() =>
      render([
        [8, 4],
        [3, 2],
      ]),
    ).toThrow(/conflict/i);
    expect(() =>
      render([
        [3, 2],
        [3, 2],
      ]),
    ).not.toThrow();
  });
  it('直接类型化输入补全布局与标记默认，保留显式零间距', () => {
    const resolved = resolveBranchDiagram({
      namespace: 'lane',
      type: 'branch',
      nodes: [{ id: 'a' }],
      branches: [{ id: 'main', nodes: ['a'] }],
      layout: { nodeGap: 0 },
    });

    expect(resolved.layout).toEqual({ direction: 'right', nodeGap: 0, laneGap: 48 });
    expect(resolved.nodes[0]).toMatchObject({
      id: 'a',
      shape: 'circle',
      layout: { minimumSize: 10, padding: 0, margin: 0 },
    });
  });

  it('使用组装的参考产物编译共享分叉和合并节点', () => {
    const result = compile({
      nodes: ['a', 'b', 'c'].map(id => ({ id, labels: [{ text: `label-${id}` }] })),
      branches: [
        { id: 'main', nodes: ['a', 'c'] },
        { id: 'feature', nodes: ['a', 'b', 'c'] },
      ],
      mainBranch: 'main',
      presentation: { title: { text: 'Roadmap' } },
    });

    expect(result.artifacts.length).toBeGreaterThan(0);
    expect(JSON.stringify(result.scene)).toContain('label-b');
  });

  it.each([
    { nodes: [{ id: 'a' }], branches: [{ id: 'x', nodes: ['a'] }], mainBranch: 'missing' },
    {
      nodes: [{ id: 'a' }],
      branches: [
        { id: 'x', nodes: ['a'] },
        { id: 'x', nodes: ['a'] },
      ],
    },
    { nodes: [{ id: 'a' }, { id: 'a' }], branches: [{ id: 'x', nodes: ['a'] }] },
    { nodes: [{ id: 'a' }], branches: [{ id: 'x', nodes: ['missing'] }] },
    {
      nodes: [{ id: 'a' }, { id: 'b' }],
      branches: [
        { id: 'x', nodes: ['a', 'b'] },
        { id: 'y', nodes: ['b', 'a'] },
      ],
    },
    { nodes: [{ id: 'a' }, { id: 'b' }], branches: [{ id: 'x', nodes: ['a'] }] },
    { nodes: [{ id: 'a' }], branches: [{ id: 'x', nodes: ['a', 'a'] }] },
  ])('拒绝无效拓扑 %j', source => expect(() => compile(source)).toThrow());

  it('拒绝冲突的共享段外观', () => {
    expect(() =>
      compile({
        nodes: [{ id: 'a' }, { id: 'b' }],
        branches: [
          { id: 'x', nodes: ['a', 'b'], style: { stroke: 'red' } },
          { id: 'y', nodes: ['a', 'b'], style: { stroke: 'blue' } },
        ],
      }),
    ).toThrow();
  });

  it('保留未注册主题与非法图例停靠字段的原始 RetikzLaneError 错误码与路径，不被外层物化兜底吞没', () => {
    const findLaneError = (error: unknown): RetikzLaneError | undefined => {
      let current = error;

      while (current !== null && typeof current === 'object') {
        if (current instanceof RetikzLaneError) return current;
        current = 'cause' in current ? current.cause : undefined;
      }

      return undefined;
    };

    try {
      compile({
        nodes: [{ id: 'a' }, { id: 'b' }],
        branches: [{ id: 'main', nodes: ['a', 'b'] }],
        frame: { legendPosition: 'left' },
      });
      expect.unreachable('Expected ResolveInvalid error');
    } catch (error) {
      const laneError = findLaneError(error);
      expect(laneError).toBeInstanceOf(RetikzLaneError);
      expect(laneError?.code).toBe(RetikzLaneErrorCode.ResolveInvalid);
      expect(laneError?.details.path).toEqual(['frame', 'legendPosition']);
    }

    try {
      compileTestResultWithArtifacts(
        {
          version: 1,
          type: 'scene',
          children: [
            BranchDiagramSchema.parse({
              namespace: 'lane',
              type: 'branch',
              theme: { name: 'unregistered-lane-theme' },
              nodes: [{ id: 'a' }, { id: 'b' }],
              branches: [{ id: 'main', nodes: ['a', 'b'] }],
            }),
          ],
        },
        {
          ...resolveCoreProviderDependencies({ contributions: [createBranchDiagramProviderContribution()] }),
          themeDefinitions: [{ name: 'unregistered-lane-theme', resolve: () => ({}) }],
        },
      );
      expect.unreachable('Expected ProviderDefinitionNotRegistered error');
    } catch (error) {
      const laneError = findLaneError(error);
      expect(laneError).toBeInstanceOf(RetikzLaneError);
      expect(laneError?.code).toBe(RetikzLaneErrorCode.ProviderDefinitionNotRegistered);
      expect(laneError?.details.key).toBe('unregistered-lane-theme');
    }
  });
});

it('Branch 自身和父 Scope 的相同标签默认值产生等价几何产物', () => {
  const defaults = { node: { label: { font: { size: 32 } } } };
  const definition = resolveCoreProviderDependencies({ contributions: [createBranchDiagramProviderContribution()] });
  const source = BranchDiagramSchema.parse({
    namespace: 'lane',
    type: 'branch',
    nodes: [{ id: 'a', labels: [{ text: 'large' }] }],
    branches: [{ id: 'main', nodes: ['a'] }],
  });
  const run = (children: IRScene['children']) =>
    compileTestResultWithArtifacts({ type: 'scene', version: 1, children }, definition).artifacts.find(
      item => item.namespace === 'lane' && item.type === 'branch',
    )?.value;
  const expected = run([{ type: 'scope', defaults, children: [source] }]);
  expect(expected).toBeDefined();
  expect(run([{ ...source, defaults }])).toEqual(expected);
});

it('关闭 shouldCaptureArtifacts 时 Branch 省略 artifact 且渲染场景与开启时一致', () => {
  const deps = resolveCoreProviderDependencies({ contributions: [createBranchDiagramProviderContribution()] });
  const observedArtifacts: Array<unknown> = [];
  const composites = (deps.composites ?? []).map(definition =>
    definition.namespace === 'lane' && definition.type === 'branch'
      ? ({
          ...definition,
          compose: (...args: Parameters<typeof definition.compose>) => {
            const result = definition.compose(...args);
            if (!('kind' in result)) observedArtifacts.push(result.artifact);
            return result;
          },
        } as typeof definition)
      : definition,
  );
  const scene: IRScene = {
    version: 1,
    type: 'scene',
    children: [
      BranchDiagramSchema.parse({
        namespace: 'lane',
        type: 'branch',
        nodes: ['a', 'b', 'c'].map(id => ({ id, labels: [{ text: `label-${id}` }] })),
        branches: [
          { id: 'main', nodes: ['a', 'c'] },
          { id: 'feature', nodes: ['a', 'b', 'c'] },
        ],
        mainBranch: 'main',
        presentation: { title: { text: 'Roadmap' } },
      }),
    ],
  };
  const options = {
    ...deps,
    composites,
    padding: 0,
    measureText: (text: string) => ({ width: text.length * 8, height: 10, ascent: 8, descent: 2 }),
  };

  const disabled = compileTestResult(scene, options);
  const enabled = compileTestResultWithArtifacts(scene, options);

  expect(disabled.artifacts).toBeUndefined();
  expect(enabled.artifacts.some(item => item.namespace === 'lane' && item.type === 'branch')).toBe(true);
  expect(observedArtifacts).toEqual([
    undefined,
    expect.objectContaining({ layout: { definition: expect.any(String) } }),
  ]);
  expect(disabled.scene).toEqual(enabled.scene);
});
