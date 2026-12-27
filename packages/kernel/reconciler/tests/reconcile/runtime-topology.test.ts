import type {
  CompileWarning,
  IRChild,
  IRScene,
  LayoutChildHandle,
  CompositeLayoutContext,
  LayoutProposal,
  ScenePrimitive,
  AnyCompositeDefinition,
} from '@retikz/core';
import {
  BuiltinCompileWarningCode,
  CompositeBaseSchema,
  defineComposite,
  definePath,
  LayoutChildProbeKind,
  naturalLayoutProposal,
  PathBaseSchema,
} from '@retikz/core';
import { readPropertyPath } from '@retikz/foundation';
import type { CompileOptions, SceneIdentity } from '@retikz/reconciler';
import { resolveSceneTopology } from '@retikz/reconciler';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import { compileTestResult, compileTestSnapshot } from '../helpers/compilation';
import { emptyFixtureLayout } from '../helpers/layout-fixture';

type PrimitiveRecords = WeakMap<ScenePrimitive, Readonly<{ identity: SceneIdentity; semanticOwner: SceneIdentity }>>;
const compileWithTopology = <const TComposite extends AnyCompositeDefinition>(
  ir: IRScene,
  options: CompileOptions<TComposite>,
  execution: { candidateRevision: number },
) => {
  const compiled = compileTestSnapshot(ir, options, { shouldCaptureProvenance: true });
  if (compiled.provenance === undefined) throw new Error('Missing provenance');
  const snapshot = resolveSceneTopology(compiled.provenance, execution.candidateRevision);
  const primitiveRecords: PrimitiveRecords = new WeakMap();
  for (const node of snapshot.topology) {
    const primitive = readPropertyPath(compiled.result.scene, node.primitivePath) as ScenePrimitive | undefined;
    if (primitive !== undefined)
      primitiveRecords.set(primitive, { identity: node.identity, semanticOwner: node.semanticOwner });
  }
  return { ...compiled, primitiveRecords, snapshot };
};

const identityKey = (identity: SceneIdentity): string => JSON.stringify(identity.path);

const flattenPrimitives = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> => {
  const flattened: Array<ScenePrimitive> = [];

  const visit = (primitive: ScenePrimitive): void => {
    flattened.push(primitive);
    if (primitive.type === 'group') primitive.children.forEach(visit);
  };

  primitives.forEach(visit);

  return flattened;
};

const resolvedResultOf = (
  context: CompositeLayoutContext,
  key: string,
  child: IRChild,
  proposal: LayoutProposal = naturalLayoutProposal,
): LayoutChildHandle => {
  const probe = context.tryLayoutChild(
    context.getOrCreateChild(key, () => child),
    proposal,
  );
  if (probe.kind === LayoutChildProbeKind.Failed) return context.raise(probe.failure);
  return probe.result;
};

const runtimeRevision = 0;

const recordsOf = (ir: IRScene) => {
  const compiled = compileWithTopology(ir, { onWarn: () => {} }, { candidateRevision: runtimeRevision });
  const metadata: PrimitiveRecords | undefined = compiled.primitiveRecords;

  return flattenPrimitives(compiled.result.scene.primitives).map(primitive => {
    const record = metadata.get(primitive);
    if (record === undefined) throw new Error('primitive metadata must be total');
    return record;
  });
};

describe('Core 规范 Runtime 拓扑', () => {
  it('把 provider 重复返回的同一 primitive 对象物化为独立 occurrence identity', () => {
    const sharedPrimitive: ScenePrimitive = {
      type: 'group',
      children: [{ type: 'rect', x: 0, y: 0, width: 10, height: 10 }],
    };
    const repeated = definePath({
      name: 'repeated',
      schema: PathBaseSchema.extend({ kind: literal('repeated') }),
      layout: () => ({
        boundsPoints: [
          [0, 0],
          [10, 10],
        ],
        outputInput: undefined,
      }),
      emit: () => [sharedPrimitive, sharedPrimitive],
    });
    const compiled = compileWithTopology(
      {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            id: 'repeated-path',
            kind: 'repeated',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: [10, 0] },
            ],
          },
        ] as IRScene['children'],
      },
      { paths: [repeated] },
      { candidateRevision: runtimeRevision },
    );
    const [first, second] = compiled.result.scene.primitives;
    const metadata = compiled.primitiveRecords;

    const firstRecord = metadata.get(first);
    const secondRecord = metadata.get(second);
    if (firstRecord === undefined || secondRecord === undefined) {
      throw new Error('repeated primitive metadata must be total');
    }

    expect(first).not.toBe(second);
    expect(firstRecord.semanticOwner).toEqual(secondRecord.semanticOwner);
    expect(firstRecord.identity).not.toEqual(secondRecord.identity);
    const topology = compiled.snapshot.topology;
    expect(topology.map(node => node.primitivePath)).toEqual([
      ['primitives', 0],
      ['primitives', 0, 'children', 0],
      ['primitives', 1],
      ['primitives', 1, 'children', 0],
    ]);
    expect(topology.map(node => node.primitivePath.at(-1))).toEqual([0, 0, 1, 0]);
    expect(topology[1].parent).toEqual(topology[0].identity);
    expect(topology[3].parent).toEqual(topology[2].identity);
    expect(topology[1].identity).not.toEqual(topology[3].identity);
  });

  it('从真实 semantic owner 与 emission role/ordinal 派生唯一 primitive identity、完整双射与父级链', () => {
    const ir: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        { type: 'node', id: 'node-a', position: [0, 0], text: 'A' },
        {
          type: 'scope',
          id: 'scope-a',
          children: [{ type: 'node', id: 'node-b', position: [80, 0], text: 'B' }],
        },
        {
          type: 'path',
          id: 'path-a',
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [80, 0] },
          ],
        },
      ],
    };
    const {
      result,
      snapshot: { topology, root },
    } = compileWithTopology(ir, {}, { candidateRevision: 0 });
    const primitivePaths = (
      primitives: ReadonlyArray<ScenePrimitive>,
      prefix: ReadonlyArray<string | number> = ['primitives'],
    ): Array<ReadonlyArray<string | number>> => {
      const paths: Array<ReadonlyArray<string | number>> = [];
      primitives.forEach((primitive, index) => {
        const path = [...prefix, index];
        paths.push(path);
        if (primitive.type === 'group') paths.push(...primitivePaths(primitive.children, [...path, 'children']));
      });
      return paths;
    };

    const identityKeys = topology.map(node => identityKey(node.identity));
    const topologyByPath = new Map(topology.map(node => [node.primitivePath.join('.'), node]));
    const semanticOwnerPaths = new Set(topology.map(node => node.semanticOwner.path.join('/')));

    expect(new Set(identityKeys).size).toBe(identityKeys.length);
    expect(topology.map(node => node.primitivePath.join('.')).sort()).toEqual(
      primitivePaths(result.scene.primitives)
        .map(path => path.join('.'))
        .sort(),
    );
    expect(semanticOwnerPaths).toContain('root/node/node-a');
    expect(semanticOwnerPaths).toContain('root/scope/scope-a');
    expect(semanticOwnerPaths).toContain('root/scope/scope-a/node/node-b');
    expect(semanticOwnerPaths).toContain('root/path/path-a');

    for (const node of topology) {
      expect(node.identity.path.slice(0, node.semanticOwner.path.length)).toEqual(node.semanticOwner.path);
      expect(node.identity.path[node.semanticOwner.path.length]).toBe('emission');
      const parentPath = node.primitivePath.slice(0, -2).join('.');
      const expectedParent = node.primitivePath.length > 2 ? topologyByPath.get(parentPath)?.identity : root;
      expect(expectedParent).toBeDefined();
      expect(node.parent).toEqual(expectedParent);
    }
  });

  it('unique id 前插与 reorder 后 identity 稳定，anonymous/duplicate 只使用 candidate-local owner', () => {
    const initial: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        { type: 'node', id: 'node-a', position: [0, 0], text: 'A' },
        { type: 'node', id: 'node-b', position: [80, 0], text: 'B' },
      ],
    };
    const next: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        { type: 'node', id: 'node-c', position: [160, 0], text: 'C' },
        { type: 'node', id: 'node-b', position: [80, 0], text: 'B' },
        { type: 'node', id: 'node-a', position: [0, 0], text: 'A' },
      ],
    };
    const identitiesOf = (records: ReturnType<typeof recordsOf>, ownerId: string): Array<string> =>
      records
        .filter(record => record.semanticOwner.path.at(-1) === ownerId)
        .map(record => identityKey(record.identity))
        .sort();
    const before = recordsOf(initial);
    const after = recordsOf(next);

    expect(identitiesOf(after, 'node-a')).toEqual(identitiesOf(before, 'node-a'));
    expect(identitiesOf(after, 'node-b')).toEqual(identitiesOf(before, 'node-b'));

    const ambiguous = recordsOf({
      version: 1,
      type: 'scene',
      children: [
        { type: 'node', id: 'duplicate', position: [0, 0], text: 'A' },
        { type: 'node', id: 'duplicate', position: [80, 0], text: 'B' },
        { type: 'node', position: [160, 0], text: 'C' },
      ],
    });

    expect(ambiguous.every(record => record.semanticOwner.path.includes('candidate'))).toBe(true);
    expect(ambiguous.some(record => record.semanticOwner.path.join('/') === 'root/node/duplicate')).toBe(false);
  });

  it('普通 Scope 不切 namespace frame，跨 boundary 同名 child 都使用 candidate-local owner', () => {
    const records = recordsOf({
      version: 1,
      type: 'scene',
      children: [
        { type: 'node', id: 'duplicate', position: [0, 0] },
        {
          type: 'scope',
          id: 'scope-a',
          children: [{ type: 'node', id: 'duplicate', position: [20, 0] }],
        },
      ],
    });
    const ownerPaths = new Set(records.map(record => record.semanticOwner.path.join('/')));

    expect([...ownerPaths].filter(path => path.includes('candidate'))).toHaveLength(2);
    expect([...ownerPaths].some(path => path.endsWith('/node/duplicate'))).toBe(false);
  });

  it('localNamespace 隔离同名 child，两个 frame 都保留稳定 owner', () => {
    const records = recordsOf({
      version: 1,
      type: 'scene',
      children: [
        { type: 'node', id: 'shared', position: [0, 0] },
        {
          type: 'scope',
          id: 'scope-a',
          localNamespace: true,
          children: [{ type: 'node', id: 'shared', position: [20, 0] }],
        },
      ],
    });
    const ownerPaths = new Set(records.map(record => record.semanticOwner.path.join('/')));

    expect(ownerPaths).toContain('root/node/shared');
    expect(ownerPaths).toContain('root/scope/scope-a/node/shared');
    expect([...ownerPaths].some(path => path.includes('candidate'))).toBe(false);
  });

  it('zIndex 重排后仍按最终 Scene occurrence 查询正确 owner', () => {
    const compiled = compileWithTopology(
      {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            id: 'front',
            zIndex: 10,
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: [10, 0] },
            ],
          },
          {
            type: 'path',
            id: 'back',
            zIndex: -10,
            children: [
              { type: 'step', kind: 'move', to: [0, 10] },
              { type: 'step', kind: 'line', to: [10, 10] },
            ],
          },
        ],
      },
      { padding: 0 },
      { candidateRevision: runtimeRevision },
    );
    const metadata = compiled.primitiveRecords;
    const ownerIds = compiled.result.scene.primitives.map(primitive =>
      metadata.get(primitive)?.semanticOwner.path.at(-1),
    );

    expect(ownerIds).toEqual(['back', 'front']);
  });

  it('layout-aware Composite 只登记选中 replay，并覆盖 transform wrapper 与其 child', () => {
    const replaying = defineComposite({
      namespace: 'test',
      type: 'topologyReplay',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('topologyReplay'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({ type: 'node', id: 'discarded', position: [-100, 0] })),
          naturalLayoutProposal,
        );
        const selected = resolvedResultOf(context, 'child:1', { type: 'node', id: 'selected', position: [0, 0] });

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(selected),
            placements: [{ layout: selected, environment: { transforms: [{ kind: 'translate', x: 20, y: 30 }] } }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const compiled = compileWithTopology(
      {
        version: 1,
        type: 'scene',
        children: [{ namespace: 'test', type: 'topologyReplay' }] as IRScene['children'],
      },
      { composites: [replaying] },
      { candidateRevision: runtimeRevision },
    );
    const primitives = flattenPrimitives(compiled.result.scene.primitives);
    const records = primitives.map(primitive => {
      const record = compiled.primitiveRecords.get(primitive);
      if (record === undefined) throw new Error('replayed primitive metadata must be total');
      return record;
    });

    expect(primitives.map(primitive => primitive.type)).toEqual(['group', 'rect']);
    expect(new Set(records.map(record => identityKey(record.identity))).size).toBe(records.length);
    expect(new Set(records.map(record => identityKey(record.semanticOwner))).size).toBe(2);
    expect(records.every(record => record.semanticOwner.path.includes('candidate'))).toBe(true);
    const owners = [...compiled.provenance!.ownerMap.entries()];
    expect(owners.some(([, owner]) => owner.id === 'discarded')).toBe(false);
    const selected = owners.find(([, owner]) => owner.id === 'selected')!;
    expect(selected[1].isGenerated).toBe(true);
    expect(selected[1].emissions).toHaveLength(1);
    const parent = compiled.provenance!.ownerMap.get(selected[1].parent!)!;
    expect(parent.kind).toBe('composite:test:topologyReplay');
    expect(parent.emissions).toHaveLength(1);
  });

  it.each([false, true])('嵌套重放保持实体来源并映射局部命名空间：%s', localNamespace => {
    const inner = defineComposite({
      namespace: 'test',
      type: 'innerProvenanceReplay',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('innerProvenanceReplay') }),
      prepare: source => source,
      layout: (_, request, context) => {
        const selected = resolvedResultOf(context, 'child:0', {
          type: 'scope',
          localNamespace,
          children: [
            { type: 'node', id: 'same', position: [0, 0] },
            { type: 'coordinate', id: 'point', position: [10, 0] },
          ],
        });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(selected),
            placements: [{ layout: selected }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const outer = defineComposite({
      namespace: 'test',
      type: 'outerProvenanceReplay',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('outerProvenanceReplay') }),
      prepare: source => source,
      layout: (_, request, context) => {
        const first = resolvedResultOf(context, 'child:0', { namespace: 'test', type: 'innerProvenanceReplay' });
        const second = resolvedResultOf(context, 'child:1', { namespace: 'test', type: 'innerProvenanceReplay' });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(first),
            placements: [
              { layout: first },
              { layout: second, environment: { transforms: [{ kind: 'translate', x: 30, y: 0 }] } },
            ],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout), context.placeChild(chosen.placements![1].layout)],
      }),
    });
    const compiled = compileWithTopology(
      {
        version: 1,
        type: 'scene',
        children: [
          { type: 'node', id: 'same', position: [-30, 0] },
          { namespace: 'test', type: 'outerProvenanceReplay' },
        ],
      },
      { composites: [inner, outer] },
      { candidateRevision: runtimeRevision },
    );
    const provenance = compiled.provenance!;
    const owners = [...provenance.ownerMap.values()];
    const namedOwners = owners.filter(owner => owner.id === 'same');
    expect(namedOwners).toHaveLength(3);
    expect(new Set(namedOwners.map(owner => owner.namespace)).size).toBe(localNamespace ? 3 : 1);
    expect(namedOwners.filter(owner => owner.isGenerated)).toHaveLength(2);
    const coordinates = owners.filter(owner => owner.id === 'point');
    expect(coordinates).toHaveLength(2);
    expect(coordinates.every(owner => owner.emissions.length === 0)).toBe(true);
    const innerOwners = owners.filter(owner => owner.kind === 'composite:test:innerProvenanceReplay');
    expect(innerOwners.map(owner => owner.index).sort()).toEqual([0, 1]);
    for (const owner of owners) {
      if (owner.parent !== undefined) expect(provenance.ownerMap.has(owner.parent)).toBe(true);
    }
    const primitives = flattenPrimitives(compiled.result.scene.primitives);
    const records = primitives.map(primitive => compiled.primitiveRecords.get(primitive)!);
    expect(new Set(records.map(record => identityKey(record.identity))).size).toBe(primitives.length);
    expect(records[0].semanticOwner.path.includes('candidate')).toBe(!localNamespace);
    expect(records.slice(1).every(record => record.semanticOwner.path.includes('candidate'))).toBe(true);
  });

  it('Composite 生成的 anonymous 与 duplicate child 都留在 candidate-local boundary', () => {
    const generated = defineComposite({
      namespace: 'test',
      type: 'generatedBoundary',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('generatedBoundary'),
      }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({
        children: [
          { type: 'node', id: 'duplicate', position: [0, 0] },
          { type: 'node', id: 'duplicate', position: [20, 0] },
          { type: 'node', position: [40, 0] },
        ],
      }),
    });
    const compiled = compileWithTopology(
      {
        version: 1,
        type: 'scene',
        children: [{ namespace: 'test', type: 'generatedBoundary' }] as IRScene['children'],
      },
      { composites: [generated] },
      { candidateRevision: runtimeRevision },
    );
    const records = flattenPrimitives(compiled.result.scene.primitives).map(primitive => {
      const record = compiled.primitiveRecords.get(primitive);
      if (record === undefined) throw new Error('generated primitive metadata must be total');
      return record;
    });

    expect(records.every(record => record.semanticOwner.path.includes('candidate'))).toBe(true);
    expect(records.some(record => record.semanticOwner.path.join('/') === 'root/node/duplicate')).toBe(false);
  });

  it('Composite 生成项与 source child 同 frame 重名时同时降级为 candidate-local owner', () => {
    const generated = defineComposite({
      namespace: 'test',
      type: 'generatedDuplicate',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('generatedDuplicate'),
      }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [{ type: 'node', id: 'duplicate', position: [20, 0] }] }),
    });
    const compiled = compileWithTopology(
      {
        version: 1,
        type: 'scene',
        children: [
          { type: 'node', id: 'duplicate', position: [0, 0] },
          { namespace: 'test', type: 'generatedDuplicate' },
        ] as IRScene['children'],
      },
      { composites: [generated] },
      { candidateRevision: runtimeRevision },
    );
    const ownerPaths = new Set(
      flattenPrimitives(compiled.result.scene.primitives).map(primitive => {
        const record = compiled.primitiveRecords.get(primitive);
        if (record === undefined) throw new Error('generated duplicate metadata must be total');
        return record.semanticOwner.path.join('/');
      }),
    );

    expect([...ownerPaths]).toHaveLength(2);
    expect([...ownerPaths].every(path => path.includes('candidate'))).toBe(true);
    expect([...ownerPaths].some(path => path.endsWith('/node/duplicate'))).toBe(false);
  });

  it('选中 replay 引入的 id 与 source child 重名时降级 source owner', () => {
    const replaying = defineComposite({
      namespace: 'test',
      type: 'replayedDuplicate',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('replayedDuplicate'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        const selected = resolvedResultOf(context, 'child:0', { type: 'node', id: 'duplicate', position: [20, 0] });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(selected),
            placements: [{ layout: selected }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const compiled = compileWithTopology(
      {
        version: 1,
        type: 'scene',
        children: [
          { type: 'node', id: 'duplicate', position: [0, 0] },
          { namespace: 'test', type: 'replayedDuplicate' },
        ] as IRScene['children'],
      },
      { composites: [replaying] },
      { candidateRevision: runtimeRevision },
    );
    const ownerPaths = new Set(
      flattenPrimitives(compiled.result.scene.primitives).map(primitive => {
        const record = compiled.primitiveRecords.get(primitive);
        if (record === undefined) throw new Error('replayed duplicate metadata must be total');
        return record.semanticOwner.path.join('/');
      }),
    );

    expect([...ownerPaths]).toHaveLength(2);
    expect([...ownerPaths].every(path => path.includes('candidate'))).toBe(true);
    expect([...ownerPaths].some(path => path.endsWith('/node/duplicate'))).toBe(false);
  });

  it('选中 replay 的 Path id 不依赖 NamespaceStack 也能降级同名 source owner', () => {
    const path = (x: number) => ({
      type: 'path' as const,
      id: 'duplicate',
      children: [
        { type: 'step' as const, kind: 'move' as const, to: [x, 0] as [number, number] },
        { type: 'step' as const, kind: 'line' as const, to: [x + 10, 0] as [number, number] },
      ],
    });
    const replaying = defineComposite({
      namespace: 'test',
      type: 'replayedPathDuplicate',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('replayedPathDuplicate'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        const selected = resolvedResultOf(context, 'child:0', path(20));
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(selected),
            placements: [{ layout: selected }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const compiled = compileWithTopology(
      {
        version: 1,
        type: 'scene',
        children: [path(0), { namespace: 'test', type: 'replayedPathDuplicate' }] as IRScene['children'],
      },
      { composites: [replaying] },
      { candidateRevision: runtimeRevision },
    );
    const ownerPaths = new Set(
      flattenPrimitives(compiled.result.scene.primitives).map(primitive => {
        const record = compiled.primitiveRecords.get(primitive);
        if (record === undefined) throw new Error('replayed Path duplicate metadata must be total');
        return record.semanticOwner.path.join('/');
      }),
    );

    expect([...ownerPaths]).toHaveLength(2);
    expect([...ownerPaths].every(ownerPath => ownerPath.includes('candidate'))).toBe(true);
    expect([...ownerPaths].some(ownerPath => ownerPath.endsWith('/path/duplicate'))).toBe(false);
  });
});

describe('Core 编译警告集合', () => {
  it('把 direct output 后发生的 replay late duplicate 排在 replay placement', () => {
    const replaying = defineComposite({
      namespace: 'test',
      type: 'outputReplayDuplicateOrder',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('outputReplayDuplicateOrder'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        const replay = resolvedResultOf(context, 'child:0', { type: 'node', id: 'duplicate', position: [20, 0] });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(replay),
            placements: [{ layout: replay }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({
        children: [
          {
            type: 'path',
            children: [{ type: 'step', kind: 'move', to: [0, 0] }],
          },
          { type: 'node', id: 'duplicate', position: [10, 0] },
          context.placeChild(chosen.placements![0].layout),
        ],
      }),
    });
    const warnings: Array<CompileWarning> = [];

    compileTestResult(
      {
        version: 1,
        type: 'scene',
        children: [{ namespace: 'test', type: 'outputReplayDuplicateOrder' }] as IRScene['children'],
      },
      { composites: [replaying], onWarn: warning => warnings.push(warning) },
    );

    expect(warnings.map(warning => warning.code)).toEqual([
      BuiltinCompileWarningCode.PathTooShort,
      BuiltinCompileWarningCode.DuplicateNodeId,
    ]);
  });

  it('把较早 replay 后发生的 replay late duplicate 排在后一个 placement', () => {
    const replaying = defineComposite({
      namespace: 'test',
      type: 'replayReplayDuplicateOrder',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('replayReplayDuplicateOrder'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        const first = resolvedResultOf(context, 'child:0', { type: 'node', id: 'duplicate', position: [20, 0] });
        const second = resolvedResultOf(context, 'child:1', { type: 'node', id: 'duplicate', position: [40, 0] });

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(first),
            placements: [{ layout: first }, { layout: second }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({
        children: [
          {
            type: 'path',
            children: [{ type: 'step', kind: 'move', to: [0, 0] }],
          },
          context.placeChild(chosen.placements![0].layout),
          context.placeChild(chosen.placements![1].layout),
        ],
      }),
    });
    const warnings: Array<CompileWarning> = [];

    compileTestResult(
      {
        version: 1,
        type: 'scene',
        children: [{ namespace: 'test', type: 'replayReplayDuplicateOrder' }] as IRScene['children'],
      },
      { composites: [replaying], onWarn: warning => warnings.push(warning) },
    );

    expect(warnings.map(warning => warning.code)).toEqual([
      BuiltinCompileWarningCode.PathTooShort,
      BuiltinCompileWarningCode.DuplicateNodeId,
    ]);
  });

  it('selected replay 内按 scopeChild occurrence 排列延迟 Path 与 duplicate warning', () => {
    const replaying = defineComposite({
      namespace: 'test',
      type: 'replayedScopeWarningOrder',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('replayedScopeWarningOrder'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        const replay = resolvedResultOf(context, 'child:0', {
          type: 'scope',
          localNamespace: true,
          children: [
            {
              type: 'path',
              children: [{ type: 'step', kind: 'move', to: [0, 0] }],
            },
            { type: 'node', id: 'duplicate', position: [20, 0] },
            { type: 'node', id: 'duplicate', position: [40, 0] },
          ],
        });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(replay),
            placements: [{ layout: replay }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const warnings: Array<CompileWarning> = [];

    compileTestResult(
      {
        version: 1,
        type: 'scene',
        children: [{ namespace: 'test', type: 'replayedScopeWarningOrder' }] as IRScene['children'],
      },
      { composites: [replaying], onWarn: warning => warnings.push(warning) },
    );

    expect(warnings.map(warning => warning.code)).toEqual([
      BuiltinCompileWarningCode.PathTooShort,
      BuiltinCompileWarningCode.DuplicateNodeId,
    ]);
  });

  it('把 selected replay warning 重映射到 placement occurrence 后再排序', () => {
    const replaying = defineComposite({
      namespace: 'test',
      type: 'replayedWarningOrder',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('replayedWarningOrder'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        const replay = resolvedResultOf(context, 'child:0', {
          type: 'path',
          children: [{ type: 'step', kind: 'move', to: [20, 0] }],
        });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(replay),
            placements: [{ layout: replay }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({
        children: [
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: { id: 'missing' } },
              { type: 'step', kind: 'line', to: [10, 0] },
            ],
          },
          context.placeChild(chosen.placements![0].layout),
        ],
      }),
    });
    const warnings: Array<CompileWarning> = [];

    compileTestResult(
      {
        version: 1,
        type: 'scene',
        children: [{ namespace: 'test', type: 'replayedWarningOrder' }] as IRScene['children'],
      },
      { composites: [replaying], onWarn: warning => warnings.push(warning) },
    );

    expect(warnings.map(warning => warning.code)).toEqual([
      BuiltinCompileWarningCode.UnresolvedNodeReference,
      BuiltinCompileWarningCode.PathTooShort,
      BuiltinCompileWarningCode.PathTooShort,
    ]);
  });

  it('按 Composite expansionPath 排列生成 Path 与后续 generated sibling warning', () => {
    const generated = defineComposite({
      namespace: 'test',
      type: 'warningOrder',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('warningOrder'),
      }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({
        children: [
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: { id: 'missing' } },
              { type: 'step', kind: 'line', to: [10, 0] },
            ],
          },
          { namespace: 'missing', type: 'composite' },
        ],
      }),
    });
    const warnings: Array<CompileWarning> = [];

    compileTestResult(
      {
        version: 1,
        type: 'scene',
        children: [{ namespace: 'test', type: 'warningOrder' }] as IRScene['children'],
      },
      { composites: [generated], onWarn: warning => warnings.push(warning) },
    );

    expect(warnings.map(warning => warning.code)).toEqual([
      BuiltinCompileWarningCode.UnresolvedNodeReference,
      BuiltinCompileWarningCode.PathTooShort,
      BuiltinCompileWarningCode.CompositeNotRegistered,
    ]);
  });

  it('按 canonical occurrence 顺序派发延迟 Path 与后续 sibling warning', () => {
    const warnings: Array<CompileWarning> = [];
    const ir: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        {
          type: 'path',
          children: [
            { type: 'step', kind: 'move', to: { id: 'missing' } },
            { type: 'step', kind: 'line', to: [10, 0] },
          ],
        },
        { namespace: 'missing', type: 'composite' },
      ] as IRScene['children'],
    };

    compileTestResult(ir, { composites: [], onWarn: warning => warnings.push(warning) });

    expect(warnings.map(warning => warning.path)).toEqual([
      ['children', 0, 'children', 0, 'to'],
      ['children', 0, 'children', 1],
      ['children', 1],
    ]);
  });

  it('完整 compile 失败时不派发已收集 warning', () => {
    const warnings: Array<CompileWarning> = [];
    const ir: IRScene = {
      version: 1,
      type: 'scene',
      children: [
        { type: 'node', id: 'duplicate', position: [0, 0], text: 'A' },
        { type: 'node', id: 'duplicate', position: [80, 0], text: 'B' },
        { type: 'node', id: 'broken', position: [160, 0], text: 'C', shape: 'missing-shape' },
      ],
    };

    expect(() => compileTestResult(ir, { onWarn: warning => warnings.push(warning) })).toThrow();
    expect(warnings).toEqual([]);
  });
});
