import { DEFAULT_CANONICAL_THEME } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { RetikzLinkError, RetikzLinkErrorCode } from '../../src/errors';
import { FlowDiagramSchema, FlowEndpointOverlapPolicy } from '../../src/flow';
import { resolveFlowThemeRegistry } from '../../src/flow/providers';
import { resolveFlowDiagram } from '../../src/flow/resolve';

const resolve = (source: unknown) =>
  resolveFlowDiagram(FlowDiagramSchema.parse(source), {
    theme: DEFAULT_CANONICAL_THEME,
    flowThemeDefinitions: resolveFlowThemeRegistry(),
  });

const expectDiagramError = (
  source: unknown,
  code: string,
  details: Readonly<Record<string, unknown>>,
): RetikzLinkError => {
  try {
    resolve(source);

    expect.unreachable('Expected Flow resolve failure');
  } catch (error) {
    if (!(error instanceof RetikzLinkError)) throw error;

    expect(error.code).toBe(code);
    expect(error.details).toMatchObject(details);

    return error;
  }
};

const singleEntityFlow = {
  namespace: 'link',
  type: 'flow',
  nodes: [{ id: 'entity', text: 'Entity' }],
  groups: [],
  layouts: [],
  children: ['entity'],
} as const;

describe('Flow Source 解析', () => {
  it('合并 defaultFlow 与节点、边局部样式覆盖', () => {
    const source = {
      namespace: 'link',
      type: 'flow',
      nodes: [
        { id: 'base', text: 'Base' },
        { id: 'explicit', text: 'Explicit', style: { color: 'green' } },
      ],
      groups: [],
      layouts: [],
      children: ['base', 'explicit'],
      edges: [
        { source: 'base', target: 'explicit', style: { color: 'green' } },
        { source: 'explicit', target: 'base' },
      ],
      defaultFlow: {
        node: { style: { fill: 'lightgray', color: 'dodgerblue' } },
        edge: { style: { strokeWidth: 2, color: 'darkorange' } },
      },
    };

    const resolved = resolve(source);
    const base = resolved.elements[0];
    const explicit = resolved.elements[1];

    expect(base).toMatchObject({ type: 'node', style: { color: 'dodgerblue', fill: 'lightgray' } });
    expect(explicit).toMatchObject({ type: 'node', style: { color: 'green', fill: 'lightgray' } });
    expect(resolved.edges[0]?.style).toMatchObject({ color: 'green', strokeWidth: 2 });
    expect(resolved.edges[1]?.style).toMatchObject({ color: 'darkorange', strokeWidth: 2 });
  });

  it('保留原始边，仅在规范端点上合并同侧落点策略', () => {
    const { Allow, Separate } = FlowEndpointOverlapPolicy;
    const resolved = resolve({
      ...singleEntityFlow,
      defaultFlow: { edge: { source: { overlap: Separate }, target: { overlap: Separate } } },
      edges: [{ source: 'entity', target: { id: 'entity', side: 'left', overlap: Allow } }],
    });
    const edge = resolved.edges[0];
    expect(edge.source).toBe(resolved.source.edges?.[0]);
    expect(edge.sourceEndpoint).toEqual({ id: 'entity', overlap: Separate });
    expect(edge.targetEndpoint).toEqual({ id: 'entity', side: 'left', overlap: Allow });
  });

  it('嵌套分组重置节点默认值时保留兄弟节点和根级节点各自的作用域', () => {
    const resolved = resolve({
      namespace: 'link',
      type: 'flow',
      defaultFlow: { node: { style: { color: 'blue' } } },
      nodes: ['inner', 'sibling', 'root'].map(id => ({ id, text: id })),
      groups: [
        { id: 'outer', defaults: { node: { style: { color: 'red' } } }, children: ['reset', 'sibling'] },
        { id: 'reset', defaults: { reset: ['node'] }, children: ['inner'] },
      ],
      children: ['outer', 'root'],
    });
    expect(resolved.elements).toMatchObject([
      { elements: [{ elements: [{ id: 'inner' }] }, { id: 'sibling', style: { color: 'red' } }] },
      { id: 'root', style: { color: 'blue' } },
    ]);
    expect(resolved.elements[0]).not.toHaveProperty('elements[0].elements[0].style.color');
  });

  it('根据所属模块的 children 顺序及目录路径重建唯一递归 Canonical 树', () => {
    const resolved = resolve({
      namespace: 'link',
      type: 'flow',
      nodes: [
        { id: 'entity', text: 'Entity' },
        { id: 'target', text: 'Target' },
      ],
      groups: [{ id: 'group', children: ['entity'] }],
      layouts: [],
      children: ['group', 'target'],
      edges: [{ source: 'entity', target: 'target' }],
    });
    const group = resolved.elements[0];
    if (group.type !== 'group') throw new Error('Expected Group');

    const entity = group.elements[0];
    if (entity.type !== 'node') throw new Error('Expected Node');

    expect(group.shell).toMatchObject({ namespace: 'link', type: 'group-shell', id: 'group' });
    expect(entity.node).toMatchObject({
      type: 'node',
      id: 'entity',
      shape: { type: 'rectangle', params: { cornerRadius: 6 } },
    });
    expect(resolved.edges[0]).toMatchObject({
      direction: 'forward',
      source: { source: 'entity', target: 'target' },
      sourceEndpoint: { id: 'entity', overlap: 'allow' },
      targetEndpoint: { id: 'target', overlap: 'allow' },
      path: ['edges', 0],
    });
  });

  it('不允许目录声明顺序影响重建的树', () => {
    const source = {
      namespace: 'link',
      type: 'flow',
      nodes: [
        { id: 'second', text: 'Second' },
        { id: 'first', text: 'First' },
      ],
      groups: [],
      layouts: [{ kind: 'linear' as const, id: 'layout', direction: 'right', children: ['first'] }],
      children: ['layout', 'second'],
    };
    const reordered = {
      ...source,
      nodes: [...source.nodes].reverse(),
    };

    const elementIds = (value: ReturnType<typeof resolve>): Array<string> =>
      value.elements.flatMap(element => [
        element.id,
        ...(element.type === 'node' ? [] : element.elements.map(child => child.id)),
      ]);

    expect(elementIds(resolve(source))).toEqual(['layout', 'first', 'second']);
    expect(elementIds(resolve(reordered))).toEqual(['layout', 'first', 'second']);
  });

  it('保留结构化 Node 文本与布局参数下沉到 Core Node', () => {
    const text = ['Frontend form', { text: 'Complete user details', fill: 'gray', font: { size: 'sm' } }];
    const resolved = resolve({
      namespace: 'link',
      type: 'flow',
      nodes: [
        {
          id: 'form',
          text,
          layout: { textAlign: 'start', lineHeight: 18, maxTextWidth: 160 },
        },
        { id: 'target', text: 'Target', shape: 'diamond' },
      ],
      groups: [],
      layouts: [],
      children: ['form', 'target'],
      edges: [{ source: 'form', target: 'target', direction: 'both' }],
    });
    const entity = resolved.elements[0];
    if (entity.type !== 'node') throw new Error('Expected Node');

    expect(entity.node).toMatchObject({
      id: 'form',
      text,
      layout: { textAlign: 'start', lineHeight: 18, maxTextWidth: 160 },
    });
    expect(resolved.elements[1]).toMatchObject({ type: 'node', node: { shape: 'diamond' } });
    expect(resolved.edges[0]?.direction).toBe('both');
  });

  it('报告后来的跨目录重复 ID 及其声明路径', () => {
    expectDiagramError(
      {
        namespace: 'link',
        type: 'flow',
        nodes: [{ id: 'duplicate', text: 'First' }],
        groups: [],
        layouts: [{ kind: 'linear' as const, id: 'duplicate', direction: 'right', children: ['duplicate'] }],
        children: ['duplicate'],
      },
      RetikzLinkErrorCode.FlowDuplicateId,
      { path: ['layouts', 0, 'id'], relatedIds: ['duplicate'] },
    );
  });

  it.each([
    {
      name: 'unknown root child',
      source: { ...singleEntityFlow, children: ['missing'] },
      path: ['children', 0],
    },
    {
      name: 'unknown Group child',
      source: {
        ...singleEntityFlow,
        layouts: [{ kind: 'linear' as const, id: 'layout', direction: 'right', children: ['missing'] }],
        children: ['layout'],
      },
      path: ['layouts', 0, 'children', 0],
    },
  ])('在编写的子路径中报告 $name', ({ source, path }) => {
    expectDiagramError(source, RetikzLinkErrorCode.FlowReferenceNotFound, {
      path,
      relatedIds: ['missing'],
    });
  });

  it.each([
    {
      name: 'duplicate child',
      source: { ...singleEntityFlow, children: ['entity', 'entity'] },
      path: ['children', 1],
      reason: 'duplicate-child',
    },
    {
      name: 'multiple parents',
      source: {
        ...singleEntityFlow,
        layouts: [{ kind: 'linear' as const, id: 'layout', direction: 'right', children: ['entity'] }],
        children: ['layout', 'entity'],
      },
      path: ['layouts', 0, 'children', 0],
      reason: 'multiple-parents',
    },
    {
      name: 'orphan declaration',
      source: {
        ...singleEntityFlow,
        nodes: [...singleEntityFlow.nodes, { id: 'orphan', text: 'Orphan' }],
      },
      path: ['nodes', 1],
      reason: 'orphan',
    },
    {
      name: 'self containment',
      source: {
        ...singleEntityFlow,
        layouts: [{ kind: 'linear' as const, id: 'layout', direction: 'right', children: ['layout'] }],
        children: ['entity'],
      },
      path: ['layouts', 0, 'children', 0],
      reason: 'self-containment',
    },
    {
      name: 'containment cycle',
      source: {
        ...singleEntityFlow,
        groups: [{ id: 'b', children: ['a'] }],
        layouts: [{ kind: 'linear' as const, id: 'a', direction: 'right', children: ['b'] }],
        children: ['entity'],
      },
      path: ['layouts', 0, 'children', 0],
      reason: 'cycle',
    },
  ])('拒绝 $name 而不修复收容', ({ source, path, reason }) => {
    expectDiagramError(source, RetikzLinkErrorCode.FlowContainmentInvalid, { path, reason });
  });

  it.each(['source', 'target'] as const)('报告确切字段路径处未解析的 %s 端点', endpoint => {
    expectDiagramError(
      {
        ...singleEntityFlow,
        edges: [
          {
            source: endpoint === 'source' ? 'missing' : 'entity',
            target: endpoint === 'target' ? 'missing' : 'entity',
          },
        ],
      },
      RetikzLinkErrorCode.FlowReferenceNotFound,
      { path: ['edges', 0, endpoint], relatedIds: ['missing'] },
    );
  });

  it.each(['source', 'target'] as const)('拒绝 Layout 作为关系 %s', endpoint => {
    expectDiagramError(
      {
        ...singleEntityFlow,
        layouts: [{ kind: 'linear' as const, id: 'layout', direction: 'right', children: ['entity'] }],
        children: ['layout'],
        edges: [
          {
            source: endpoint === 'source' ? 'layout' : 'entity',
            target: endpoint === 'target' ? 'layout' : 'entity',
          },
        ],
      },
      RetikzLinkErrorCode.FlowEndpointInvalid,
      {
        path: ['edges', 0, endpoint],
        relatedIds: ['layout'],
        reason: 'layout-endpoint',
      },
    );
  });

  it('保持可见的 Group 端点、自循环、并行关系、循环和交叉 Group 引用合法', () => {
    const resolved = resolve({
      namespace: 'link',
      type: 'flow',
      nodes: [
        { id: 'a', text: 'A' },
        { id: 'b', text: 'B' },
      ],
      groups: [
        { id: 'left', children: ['a'] },
        { id: 'right', children: ['b'] },
      ],
      layouts: [],
      children: ['left', 'right'],
      edges: [
        { source: 'a', target: 'a' },
        { source: 'a', target: 'b' },
        { source: 'a', target: 'b' },
        { source: 'b', target: 'a' },
        { source: 'left', target: 'right' },
      ],
    });

    expect(resolved.edges.map(relation => [relation.sourceEndpoint.id, relation.targetEndpoint.id])).toEqual([
      ['a', 'a'],
      ['a', 'b'],
      ['a', 'b'],
      ['b', 'a'],
      ['left', 'right'],
    ]);
  });
});
