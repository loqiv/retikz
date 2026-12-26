import type { CompileWarning, IRChild } from '@retikz/core';
import { resolveCoreProviderDependencies } from '@retikz/core';
import { expect, it } from 'vitest';

import type { BranchDiagramDefinitionOptions, BranchLayoutOutput } from '../../src/branch';
import {
  BranchDiagramArtifactSchema,
  BranchDiagramSchema,
  createBranchDiagramProviderContribution,
  defineBranchLayout,
  lanesBranchLayoutDefinition,
} from '../../src/branch';
import { compileTestResultWithArtifacts } from '../helpers/compilation';
import { sceneNodes } from '../helpers/scene-geometry';

const compile = (source: Record<string, unknown>, options: BranchDiagramDefinitionOptions = {}) => {
  const warnings: Array<CompileWarning> = [];
  const result = compileTestResultWithArtifacts(
    {
      version: 1,
      type: 'scene',
      children: [BranchDiagramSchema.parse({ namespace: 'lane', type: 'branch', ...source })],
    },
    {
      ...resolveCoreProviderDependencies({ contributions: [createBranchDiagramProviderContribution(options)] }),
      padding: 0,
      measureText: text => ({ width: text.length * 8, height: 10, ascent: 8, descent: 2 }),
      onWarn: warning => warnings.push(warning),
    },
  );
  return { ...result, warnings };
};

const source = {
  nodes: ['a', 'b', 'c'].map(id => ({ id, labels: [{ text: `long label ${id}` }] })),
  branches: [
    { id: 'main', nodes: ['a', 'c'] },
    { id: 'side', nodes: ['a', 'b', 'c'] },
  ],
  mainBranch: 'main',
};

it('当目录顺序与分支进度不同时，保持布局确定性', () => {
  const reversed = { ...source, nodes: [...source.nodes].reverse() };
  const first = compile(reversed);

  expect(compile(reversed).artifacts).toEqual(first.artifacts);

  const artifact = BranchDiagramArtifactSchema.parse(first.artifacts.find(value => value.type === 'branch')?.value);
  const positions = new Map(artifact.nodes.map(node => [node.id, node.position[0]]));

  expect(positions.get('a')).toBeLessThan(positions.get('b')!);
  expect(positions.get('b')).toBeLessThan(positions.get('c')!);
});

const invalidOutputs: Array<{
  name: string;
  change: (output: BranchLayoutOutput) => BranchLayoutOutput;
}> = [
  { name: 'missing node', change: output => ({ ...output, nodes: output.nodes.slice(1) }) },
  {
    name: 'extra node',
    change: output => ({ ...output, nodes: [...output.nodes, { id: 'extra', position: [0, 0], lane: 0 }] }),
  },
  {
    name: 'nonfinite coordinate',
    change: output => ({
      ...output,
      nodes: output.nodes.map(node => (node.id === 'b' ? { ...node, position: [NaN, 0] } : node)),
    }),
  },
  {
    name: 'broken main lane',
    change: output => ({ ...output, nodes: output.nodes.map(node => (node.id === 'c' ? { ...node, lane: 3 } : node)) }),
  },
  {
    name: 'overlapping lanes',
    change: output => ({
      ...output,
      nodes: output.nodes.map(node => ({ ...node, position: [node.position[0], 0] })),
      segments: output.segments.map(segment => ({ ...segment, points: segment.points.map(point => [point[0], 0]) })),
    }),
  },
  {
    name: 'wrong route endpoint',
    change: output => ({
      ...output,
      segments: output.segments.map(segment => ({ ...segment, points: [[999, 999], ...segment.points.slice(1)] })),
    }),
  },
];

it.each(invalidOutputs)('拒绝自定义布局输出：$name', ({ change }) => {
  const definition = defineBranchLayout({
    name: 'invalid',
    description: 'Invalid geometry fixture',
    layout: input => change(lanesBranchLayoutDefinition.layout(input)),
  });

  expect(() => compile(source, { branchLayouts: [definition], defaultBranchLayout: definition.name })).toThrow();
});

it.each(['right', 'left', 'up', 'down'])('将共享标记几何体与 %s 方向上组装的 Scene 对齐', direction => {
  const result = compile({
    ...source,
    layout: { direction },
    presentation: { title: { text: 'Title' }, description: { text: 'Caption' } },
    frame: { padding: 16 },
  });
  const envelope = result.artifacts.find(artifact => artifact.namespace === 'lane' && artifact.type === 'branch');
  const artifact = BranchDiagramArtifactSchema.parse(envelope?.value);

  expect(artifact.nodes).toHaveLength(3);
  expect(artifact.segments).toHaveLength(3);
  expect(artifact.nodes.find(node => node.id === 'a')?.lane).toBe(artifact.nodes.find(node => node.id === 'c')?.lane);

  for (const node of artifact.nodes) {
    expect(node.markerBounds.width).toBe(10);
    expect(node.visualBounds.width).toBeGreaterThan(10);

    const observed = sceneNodes(result.scene).find(primitive => primitive.id === node.id);
    if (observed === undefined) throw new Error('Missing node primitive');
    expect(observed.rect.x).toBeCloseTo(node.position[0]);
    expect(observed.rect.y).toBeCloseTo(node.position[1]);
  }
});

it('合并相同的有向线段，同时保留两个分支对应关系', () => {
  const result = compile({
    nodes: [{ id: 'a' }, { id: 'b' }],
    branches: [
      { id: 'x', nodes: ['a', 'b'], style: { stroke: 'red', strokeWidth: 2 } },
      { id: 'y', nodes: ['a', 'b'], style: { strokeWidth: 2, stroke: 'red' } },
    ],
  });
  const artifact = BranchDiagramArtifactSchema.parse(result.artifacts.find(value => value.type === 'branch')?.value);

  expect(artifact.segments).toHaveLength(1);
  expect(artifact.branches.map(branch => branch.segments)).toEqual([[0], [0]]);
});

it('通过相同的注册表使用自定义布局并拒绝省略的几何图形', () => {
  const custom = defineBranchLayout({ ...lanesBranchLayoutDefinition, name: 'custom' });

  expect(
    compile(source, { branchLayouts: [custom], defaultBranchLayout: custom.name }).scene.primitives.length,
  ).toBeGreaterThan(0);

  const invalid = defineBranchLayout({ ...custom, layout: input => ({ ...custom.layout(input), segments: [] }) });

  expect(() => compile(source, { branchLayouts: [invalid], defaultBranchLayout: invalid.name })).toThrow();
  expect(() => compile(source, { defaultBranchLayout: 'missing' })).toThrow();
  expect(() => compile(source, { branchLayouts: [{ ...custom, name: 'lanes' }] })).toThrow();
});

it('支持独立节点并保持本地命名空间独立', () => {
  const child: IRChild = BranchDiagramSchema.parse({
    namespace: 'lane',
    type: 'branch',
    localNamespace: true,
    nodes: [{ id: 'only' }],
    branches: [{ id: 'only', nodes: ['only'] }],
  });
  const result = compileTestResultWithArtifacts(
    { version: 1, type: 'scene', children: [child, child] },
    resolveCoreProviderDependencies({ contributions: [createBranchDiagramProviderContribution()] }),
  );

  expect(result.artifacts.filter(artifact => artifact.type === 'branch')).toHaveLength(2);
});

it('保留显式根默认值并在根变换后发布几何体', () => {
  const result = compile({
    ...source,
    defaults: { node: { style: { stroke: 'red', font: { size: 24 } } } },
    transforms: [{ kind: 'translate', x: 100, y: 50 }],
  });
  const artifact = BranchDiagramArtifactSchema.parse(result.artifacts.find(value => value.type === 'branch')?.value);

  for (const node of artifact.nodes) {
    const marker = sceneNodes(result.scene).find(primitive => primitive.id === node.id);

    expect(marker?.rect.x).toBeCloseTo(node.position[0] + 100);
    expect(marker?.rect.y).toBeCloseTo(node.position[1] + 50);
  }

  expect(JSON.stringify(result.scene)).toContain('red');
});

const segmentIntersectsInterior = (
  start: readonly [number, number],
  end: readonly [number, number],
  bounds: Readonly<{ x: number; y: number; width: number; height: number }>,
): boolean => {
  const minX = bounds.x + 1e-6;
  const maxX = bounds.x + bounds.width - 1e-6;
  const minY = bounds.y + 1e-6;
  const maxY = bounds.y + bounds.height - 1e-6;
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  let tMin = 0;
  let tMax = 1;

  for (const [origin, delta, lower, upper] of [
    [start[0], dx, minX, maxX],
    [start[1], dy, minY, maxY],
  ] as const) {
    if (Math.abs(delta) <= 1e-12) {
      if (origin < lower || origin > upper) return false;
      continue;
    }
    const inv = 1 / delta;
    const t0 = (lower - origin) * inv;
    const t1 = (upper - origin) * inv;
    tMin = Math.max(tMin, Math.min(t0, t1));
    tMax = Math.min(tMax, Math.max(t0, t1));
    if (tMin > tMax) return false;
  }

  return tMax >= tMin;
};

it.each(['right', 'left', 'down', 'up'] as const)(
  '四节点分叉/合并图在 %s 方向下跨轨折线绕开主线中间节点且无重叠告警',
  direction => {
    const fourNodeSource = {
      layout: { direction },
      nodes: [
        { id: 'c1', labels: [{ text: 'Init' }] },
        { id: 'c2', labels: [{ text: 'Main' }] },
        { id: 'c3', labels: [{ text: 'Merge' }] },
        { id: 'f1', labels: [{ text: 'Feature' }] },
      ],
      branches: [
        { id: 'main', nodes: ['c1', 'c2', 'c3'] },
        { id: 'feat', nodes: ['c1', 'f1', 'c3'] },
      ],
      mainBranch: 'main',
    };
    const result = compile(fourNodeSource);
    const artifact = BranchDiagramArtifactSchema.parse(result.artifacts.find(value => value.type === 'branch')?.value);

    for (const segment of artifact.segments) {
      for (const node of artifact.nodes) {
        if (node.id === segment.source || node.id === segment.target) continue;

        for (let index = 1; index < segment.points.length; index += 1) {
          expect(segmentIntersectsInterior(segment.points[index - 1], segment.points[index], node.markerBounds)).toBe(
            false,
          );
        }
      }
    }

    expect(result.warnings.some(warning => warning.code === 'BranchSegmentNodeOverlap')).toBe(false);
  },
);

it('当分支段穿过同轨或自定义布局中间节点时发出 BranchSegmentNodeOverlap 非致命告警', () => {
  const result = compile({
    nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    branches: [
      { id: 'main', nodes: ['a', 'b', 'c'] },
      { id: 'skip', nodes: ['a', 'c'] },
    ],
    mainBranch: 'main',
  });

  expect(result.warnings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        code: 'BranchSegmentNodeOverlap',
        path: ['children', 0, 'branches', 1, 'nodes'],
      }),
    ]),
  );
});
